// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrate, schemaVersion } from './migrate';
import { migrations, type Migration } from './migrations';

function openDatabase(): DatabaseSync {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  return database;
}

function names(database: DatabaseSync, table: string): readonly string[] {
  return database
    .prepare(`SELECT name FROM ${table} ORDER BY name`)
    .all()
    .map((row) => String(row.name));
}

describe('migrate', () => {
  it('builds the whole schema on an empty database', () => {
    const database = openDatabase();

    migrate(database);

    expect(schemaVersion(database)).toBe(migrations.length);
    expect(names(database, 'cities')).toEqual(['Kraków']);
    expect(names(database, "sqlite_master WHERE type = 'table'")).toEqual(
      expect.arrayContaining(['users', 'profiles', 'courts', 'districts', 'games', 'cities']),
    );
  });

  it('does nothing the second time', () => {
    const database = openDatabase();
    migrate(database);

    migrate(database);

    expect(schemaVersion(database)).toBe(migrations.length);
  });

  it('turns foreign keys back on afterwards', () => {
    const database = openDatabase();

    migrate(database);

    expect(database.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
  });

  describe('from the schema before cities', () => {
    function databaseWithOldData(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 1));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO districts (name, latitude, longitude)
        VALUES ('Kazimierz', 50.05, 19.94), ('Podgórze', 50.04, 19.95);
        INSERT INTO courts (id, name, district)
        VALUES (7, 'Kazimierz Clay Club', 'Kazimierz'), (9, 'Podgórze Arena', 'Podgórze');
        INSERT INTO profiles (user_id, name, district, rating, formats, times, created_at, updated_at)
        VALUES ('u1', 'Ana', 'Podgórze', 3.5, '[]', '[]', 'now', 'now');
        INSERT INTO games (id, host_id, court_id, starts_at, format, rating, spots, looking_for, note, created_at)
        VALUES ('g1', 'u1', 9, '2026-11-05T17:00:00.000Z', 'singles', 3.5, 1, 'nearLevel', '', 'now');
        INSERT INTO game_participants (game_id, user_id, joined_at) VALUES ('g1', 'u2', 'now');
        INSERT INTO saved_players (user_id, player_id, created_at) VALUES ('u2', 'u1', 'now');
      `);
      return database;
    }

    it('moves the existing rows to Kraków and keeps them linked', () => {
      const database = databaseWithOldData();

      migrate(database);

      const profile = database
        .prepare(
          `SELECT cities.slug AS city, districts.name AS district FROM profiles
           JOIN districts ON districts.id = profiles.district_id
           JOIN cities ON cities.id = profiles.city_id WHERE user_id = 'u1'`,
        )
        .get();
      expect(profile).toMatchObject({ city: 'krakow', district: 'Podgórze' });
      expect(names(database, 'courts')).toEqual(['Kazimierz Clay Club', 'Podgórze Arena']);
    });

    it('keeps court ids, so games still point at the same court', () => {
      const database = databaseWithOldData();

      migrate(database);

      const game = database
        .prepare(
          `SELECT courts.name FROM games JOIN courts ON courts.id = games.court_id WHERE games.id = 'g1'`,
        )
        .get();
      expect(game?.name).toBe('Podgórze Arena');
      expect(database.prepare('SELECT COUNT(*) AS total FROM game_participants').get()?.total).toBe(
        1,
      );
      expect(database.prepare('SELECT COUNT(*) AS total FROM saved_players').get()?.total).toBe(1);
    });

    it('leaves no broken foreign keys', () => {
      const database = databaseWithOldData();

      migrate(database);

      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('stops, and changes nothing, when a profile has a district that does not exist', () => {
      const database = databaseWithOldData();
      database.exec('PRAGMA foreign_keys = OFF');
      database.exec(`INSERT INTO profiles (user_id, name, district, rating, formats, times, created_at, updated_at)
                     VALUES ('u2', 'Ben', 'Atlantis', 3, '[]', '[]', 'now', 'now')`);
      database.exec('PRAGMA foreign_keys = ON');

      expect(() => migrate(database)).toThrow('district that does not exist');

      expect(schemaVersion(database)).toBe(1);
      expect(database.prepare('SELECT COUNT(*) AS total FROM profiles').get()?.total).toBe(2);
    });

    it('refuses a district that does not belong to the profile city', () => {
      const database = databaseWithOldData();
      migrate(database);
      database.exec(`INSERT INTO cities (slug, name, country, timezone, latitude, longitude)
                     VALUES ('other', 'Other', 'PL', 'Europe/Warsaw', 0, 0)`);

      expect(() =>
        database.exec(`UPDATE profiles SET city_id = (SELECT id FROM cities WHERE slug = 'other')`),
      ).toThrow();
    });
  });

  describe('court sources', () => {
    it('marks the courts that exist as demo courts and links Kraków to GeoNames', () => {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 2));
      database.exec(`INSERT INTO districts (city_id, name, latitude, longitude)
                     VALUES (1, 'Kazimierz', 50.05, 19.94);
                     INSERT INTO courts (city_id, district_id, name)
                     VALUES (1, (SELECT id FROM districts WHERE name = 'Kazimierz'), 'Old Court')`);

      migrate(database);

      expect(
        database.prepare("SELECT source, removed_at FROM courts WHERE name = 'Old Court'").get(),
      ).toMatchObject({
        source: 'demo',
        removed_at: null,
      });
      expect(
        database.prepare("SELECT geonames_id FROM cities WHERE slug = 'krakow'").get()?.geonames_id,
      ).toBe(3094802);
    });

    it('keeps an OSM element once per city, so a re-import finds the court it made', () => {
      const database = openDatabase();
      migrate(database);
      database.exec(`INSERT INTO districts (city_id, name, latitude, longitude) VALUES (1, 'D', 0, 0);
                     INSERT INTO courts (city_id, district_id, name, source) VALUES (1, (SELECT id FROM districts WHERE name = 'D'), 'C', 'osm');
                     INSERT INTO court_osm_elements (city_id, osm_type, osm_id, court_id) VALUES (1, 'way', 5, (SELECT id FROM courts WHERE name = 'C'))`);

      expect(() =>
        database.exec(
          `INSERT INTO court_osm_elements (city_id, osm_type, osm_id, court_id) VALUES (1, 'way', 5, 1)`,
        ),
      ).toThrow();
    });

    it('moves existing elements to the city of their court', () => {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 3));
      database.exec(`INSERT INTO districts (city_id, name, latitude, longitude) VALUES (1, 'D', 0, 0);
                     INSERT INTO courts (city_id, district_id, name, source) VALUES (1, (SELECT id FROM districts WHERE name = 'D'), 'C', 'osm');
                     INSERT INTO court_osm_elements (osm_type, osm_id, court_id) VALUES ('way', 5, (SELECT id FROM courts WHERE name = 'C'))`);

      migrate(database);

      expect(database.prepare('SELECT city_id, osm_id FROM court_osm_elements').all()).toEqual([
        expect.objectContaining({ city_id: 1, osm_id: 5 }),
      ]);
    });
  });

  describe('conversations', () => {
    function databaseWithPlayers(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 4));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO saved_players (user_id, player_id, created_at) VALUES ('u2', 'u1', 'now');
      `);
      return database;
    }

    it('adds the tables to a database that has rows, and keeps the rows', () => {
      const database = databaseWithPlayers();

      migrate(database);

      expect(names(database, "sqlite_master WHERE type = 'table'")).toEqual(
        expect.arrayContaining(['conversations', 'messages', 'conversation_members']),
      );
      expect(database.prepare('SELECT COUNT(*) AS total FROM users').get()?.total).toBe(2);
      expect(database.prepare('SELECT COUNT(*) AS total FROM saved_players').get()?.total).toBe(1);
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('allows one conversation per pair, with the smaller id first', () => {
      const database = databaseWithPlayers();
      migrate(database);
      const insert = (a: string, b: string, id: string): void =>
        database.exec(
          `INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('${id}', '${a}', '${b}', 'now')`,
        );

      insert('u1', 'u2', 'c1');

      expect(() => insert('u2', 'u1', 'c2')).toThrow();
      expect(() => insert('u1', 'u2', 'c3')).toThrow();
    });

    it('refuses the same client message id twice from one sender in a conversation', () => {
      const database = databaseWithPlayers();
      migrate(database);
      database.exec(
        `INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('c1', 'u1', 'u2', 'now')`,
      );
      const send = (sender: string): void =>
        database.exec(
          `INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
           VALUES (lower(hex(randomblob(8))), 'c1', '${sender}', 'k1', 'hi', 'now')`,
        );

      send('u1');

      expect(() => send('u1')).toThrow();
      expect(() => send('u2')).not.toThrow();
    });
  });

  describe('message invites', () => {
    it('keeps the messages that exist and gives them no invite', () => {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 5));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('c1', 'u1', 'u2', 'now');
        INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
        VALUES ('m1', 'c1', 'u1', 'k1', 'hi', 'now');
      `);

      migrate(database, migrations.slice(0, 6));

      expect(
        database.prepare('SELECT body, invite_court, invite_slot FROM messages').all(),
      ).toEqual([expect.objectContaining({ body: 'hi', invite_court: null, invite_slot: null })]);
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });
  });

  describe('game invites', () => {
    function databaseWithInviteMessage(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 6));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('c1', 'u1', 'u2', 'now');
        INSERT INTO messages
          (id, conversation_id, sender_id, client_message_id, body, invite_court, invite_slot, created_at)
        VALUES ('m1', 'c1', 'u1', 'k1', 'Play?', 'Park', 'Tomorrow 10:00', 'now'),
               ('m2', 'c1', 'u2', 'k2', 'Sure', NULL, NULL, 'now');
      `);
      return database;
    }

    it('keeps the messages, and drops the old court and slot columns', () => {
      const database = databaseWithInviteMessage();

      migrate(database);

      expect(database.prepare('SELECT id, body FROM messages ORDER BY rowid').all()).toEqual([
        expect.objectContaining({ id: 'm1', body: 'Play?' }),
        expect.objectContaining({ id: 'm2', body: 'Sure' }),
      ]);
      expect(names(database, "pragma_table_info('messages')")).not.toContain('invite_court');
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('allows one invite per message and only known statuses', () => {
      const database = databaseWithInviteMessage();
      migrate(database);
      const district = `INSERT INTO districts (city_id, name, latitude, longitude) VALUES (1, 'D', 0, 0)`;
      database.exec(district);
      database.exec(
        `INSERT INTO courts (city_id, district_id, name) VALUES (1, (SELECT id FROM districts WHERE name = 'D'), 'C')`,
      );
      const invite = (id: string, status: string): void =>
        database.exec(
          `INSERT INTO game_invites (id, message_id, conversation_id, proposer_id, invitee_id, court_id, starts_at, status, created_at)
           VALUES ('${id}', 'm1', 'c1', 'u1', 'u2', 1, '2026-11-12T09:00:00.000Z', '${status}', 'now')`,
        );

      invite('i1', 'pending');

      expect(() => invite('i2', 'pending')).toThrow();
      expect(() => database.exec(`UPDATE game_invites SET status = 'maybe'`)).toThrow();
    });
  });

  describe('deleted users', () => {
    it('adds deleted_at and leaves existing users active', () => {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 7));
      database.exec(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'x', 'now')",
      );

      migrate(database);

      expect(database.prepare('SELECT deleted_at FROM users WHERE id = ?').get('u1')).toEqual({
        deleted_at: null,
      });
    });
  });

  describe('game durations', () => {
    function databaseWithGameAndInvite(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 8));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO districts (city_id, name, latitude, longitude) VALUES (1, 'D', 0, 0);
        INSERT INTO courts (city_id, district_id, name)
        VALUES (1, (SELECT id FROM districts WHERE name = 'D'), 'C');
        INSERT INTO games (id, host_id, court_id, starts_at, format, rating, spots, looking_for, note, created_at)
        VALUES ('g1', 'u1', (SELECT id FROM courts WHERE name = 'C'), '2026-11-12T09:00:00.000Z',
                'singles', 3.5, 1, 'nearLevel', '', 'now');
        INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('c1', 'u1', 'u2', 'now');
        INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
        VALUES ('m1', 'c1', 'u1', 'k1', 'Play?', 'now');
        INSERT INTO game_invites (id, message_id, conversation_id, proposer_id, invitee_id, court_id, starts_at, status, game_id, created_at)
        VALUES ('i1', 'm1', 'c1', 'u1', 'u2', (SELECT id FROM courts WHERE name = 'C'),
                '2026-11-12T09:00:00.000Z', 'accepted', 'g1', 'now');
      `);
      return database;
    }

    it('makes the games and invites that exist 90 minutes long and keeps their links', () => {
      const database = databaseWithGameAndInvite();

      migrate(database);

      expect(database.prepare('SELECT id, duration_minutes FROM games').all()).toEqual([
        expect.objectContaining({ id: 'g1', duration_minutes: 90 }),
      ]);
      expect(
        database.prepare('SELECT id, game_id, duration_minutes FROM game_invites').all(),
      ).toEqual([expect.objectContaining({ id: 'i1', game_id: 'g1', duration_minutes: 90 })]);
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('allows only 60, 90 or 120 minutes', () => {
      const database = databaseWithGameAndInvite();
      migrate(database);

      expect(() =>
        database.exec("UPDATE games SET duration_minutes = 120 WHERE id = 'g1'"),
      ).not.toThrow();
      expect(() =>
        database.exec("UPDATE games SET duration_minutes = 75 WHERE id = 'g1'"),
      ).toThrow();
      expect(() =>
        database.exec("UPDATE game_invites SET duration_minutes = 45 WHERE id = 'i1'"),
      ).toThrow();
    });
  });

  describe('game cancellations', () => {
    function databaseWithGame(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 9));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO districts (city_id, name, latitude, longitude) VALUES (1, 'D', 0, 0);
        INSERT INTO courts (city_id, district_id, name)
        VALUES (1, (SELECT id FROM districts WHERE name = 'D'), 'C');
        INSERT INTO games (id, host_id, court_id, starts_at, format, rating, spots, looking_for, note, created_at)
        VALUES ('g1', 'u1', (SELECT id FROM courts WHERE name = 'C'), '2026-11-12T09:00:00.000Z',
                'singles', 3.5, 1, 'nearLevel', '', 'now');
      `);
      return database;
    }

    it('keeps the games that exist, none of them cancelled', () => {
      const database = databaseWithGame();

      migrate(database);

      expect(database.prepare('SELECT id, cancelled_at, cancelled_by FROM games').all()).toEqual([
        expect.objectContaining({ id: 'g1', cancelled_at: null, cancelled_by: null }),
      ]);
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('stores notifications of known types for a game, and removes them with the game', () => {
      const database = databaseWithGame();
      migrate(database);
      const notify = (id: string, type: string): void =>
        database.exec(
          `INSERT INTO notifications (id, user_id, type, game_id, actor_id, created_at)
           VALUES ('${id}', 'u2', '${type}', 'g1', 'u1', 'now')`,
        );

      notify('n1', 'game_cancelled');

      expect(() => notify('n2', 'birthday')).toThrow();
      database.exec("DELETE FROM games WHERE id = 'g1'");
      expect(database.prepare('SELECT COUNT(*) AS count FROM notifications').get()).toEqual({
        count: 0,
      });
    });
  });

  describe('day notes', () => {
    function databaseWithPlayer(): DatabaseSync {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 10));
      database.exec(
        "INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@example.com', 'x', 'now')",
      );
      return database;
    }

    function write(database: DatabaseSync, date: string, text: string): void {
      database
        .prepare(
          "INSERT INTO day_notes (user_id, date, text, updated_at) VALUES ('u1', ?, ?, 'now')",
        )
        .run(date, text);
    }

    it('adds the table to a database that has players, and keeps them', () => {
      const database = databaseWithPlayer();

      migrate(database);

      expect(names(database, "sqlite_master WHERE type = 'table'")).toContain('day_notes');
      expect(database.prepare('SELECT COUNT(*) AS total FROM users').get()?.total).toBe(1);
      expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    });

    it('allows one note per player and day, and no empty note', () => {
      const database = databaseWithPlayer();
      migrate(database);

      write(database, '2026-11-02', 'Restring racket');

      expect(() => write(database, '2026-11-02', 'Second note')).toThrow();
      expect(() => write(database, '2026-11-03', '')).toThrow();
      expect(() => write(database, '2026-11-03', 'Ask Ola')).not.toThrow();
    });
  });

  describe('message deliveries', () => {
    it('adds an empty queue to a database that has messages, and empties with them', () => {
      const database = openDatabase();
      migrate(database, migrations.slice(0, 11));
      database.exec(`
        INSERT INTO users (id, email, password_hash, created_at)
        VALUES ('u1', 'a@example.com', 'x', 'now'), ('u2', 'b@example.com', 'x', 'now');
        INSERT INTO conversations (id, user_a, user_b, created_at) VALUES ('c1', 'u1', 'u2', 'now');
        INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
        VALUES ('m1', 'c1', 'u1', 'k1', 'Hi', 'now');
      `);
      const waiting = () =>
        database.prepare('SELECT COUNT(*) AS total FROM message_deliveries').get()?.total;

      migrate(database);

      expect(waiting()).toBe(0);
      expect(database.prepare('SELECT body FROM messages').all()).toEqual([{ body: 'Hi' }]);
      database.exec("INSERT INTO message_deliveries (message_id) VALUES ('m1')");
      database.exec("DELETE FROM messages WHERE id = 'm1'");
      expect(waiting()).toBe(0);
    });
  });

  describe('when a migration fails', () => {
    const failing: Migration = {
      version: 2,
      name: 'failing',
      up: (database) => {
        database.exec('CREATE TABLE half_done (id INTEGER)');
        throw new Error('boom');
      },
    };

    it('undoes that migration and stays on the last version that worked', () => {
      const database = openDatabase();

      expect(() => migrate(database, [migrations[0] ?? failing, failing])).toThrow('boom');

      expect(schemaVersion(database)).toBe(1);
      expect(names(database, "sqlite_master WHERE name = 'half_done'")).toEqual([]);
      expect(database.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
    });
  });
});
