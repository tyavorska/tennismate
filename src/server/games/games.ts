import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { calendarEventSchema, type CalendarEvent, type GamePlayer } from '@/entities/game';
import {
  deletedPlayerName,
  formatRating,
  gameFormatLabels,
  gameFormatSchema,
  initialsOf,
  openGameSchema,
  participationSchema,
  type NewGame,
  type OpenGame,
  type Participation,
  type Player,
} from '@/entities/player';
import type { User } from '@/entities/user';
import {
  addDays,
  daysBetween,
  endOfDayUtc,
  isoDateSchema,
  toWallClock,
  todayIn,
  zonedToUtc,
  type IsoDate,
} from '@/shared/lib';
import { db, transaction } from '../db';
import { DomainError } from '../http';
import { cancelGame, tellHost } from '../messages';
import { requireProfile } from '../profiles';
import { endOf, refuseClash } from './clashes';
import { dateForDay, dayOfDate, finderDays } from './schedule';

type CityRef = Player['city'];

const spotsByFormat = { singles: 1, doubles: 3, hitting: 1 } as const satisfies Record<
  z.infer<typeof gameFormatSchema>,
  number
>;

const gameRowSchema = z.object({
  id: z.string(),
  host_id: z.string(),
  host_name: z.string(),
  court: z.string(),
  district: z.string(),
  starts_at: z.string(),
  duration_minutes: z.number(),
  format: gameFormatSchema,
  rating: z.number(),
  spots: z.number(),
  taken: z.number(),
  joined: z.number(),
  /** 1 for a game two players agreed in a chat. It is never listed or joined by others. */
  is_invite: z.number(),
  guest_name: z.string().nullable(),
});
type GameRow = z.infer<typeof gameRowSchema>;

const selectGames = `
  SELECT games.id, games.host_id, profiles.name AS host_name, courts.name AS court,
         districts.name AS district, games.starts_at, games.duration_minutes, games.format, games.rating, games.spots,
         (SELECT COUNT(*) FROM game_participants WHERE game_id = games.id) AS taken,
         EXISTS (SELECT 1 FROM game_participants
                 WHERE game_id = games.id AND user_id = ?) AS joined,
         EXISTS (SELECT 1 FROM game_invites WHERE game_id = games.id) AS is_invite,
         (SELECT guest.name FROM game_participants
          JOIN profiles AS guest ON guest.user_id = game_participants.user_id
          WHERE game_participants.game_id = games.id LIMIT 1) AS guest_name
  FROM games
  JOIN profiles ON profiles.user_id = games.host_id
  JOIN courts ON courts.id = games.court_id
  JOIN districts ON districts.id = courts.district_id`;

const playerRowSchema = z.object({
  game_id: z.string(),
  id: z.string(),
  name: z.string(),
  rating: z.number(),
  district: z.string(),
  is_host: z.number(),
});

type OtherPlayer = GamePlayer & Readonly<{ isHost: boolean }>;

/** The others in each game the viewer hosts or joined, the host first. No names of other games. */
function othersIn(
  rows: readonly GameRow[],
  viewerId: string,
): ReadonlyMap<string, readonly OtherPlayer[]> {
  const ids = rows
    .filter((row) => row.host_id === viewerId || row.joined === 1)
    .map((row) => row.id);
  const players = db
    .prepare(
      `SELECT members.game_id, profiles.user_id AS id, profiles.name, profiles.rating,
              districts.name AS district, members.is_host
       FROM (SELECT id AS game_id, host_id AS user_id, 1 AS is_host, created_at AS since FROM games
             UNION ALL
             SELECT game_id, user_id, 0, joined_at FROM game_participants) AS members
       JOIN profiles ON profiles.user_id = members.user_id
       JOIN districts ON districts.id = profiles.district_id
       WHERE members.game_id IN (SELECT value FROM json_each(?)) AND members.user_id != ?
       ORDER BY members.is_host DESC, members.since`,
    )
    .all(JSON.stringify(ids), viewerId);

  return z
    .array(playerRowSchema)
    .parse(players)
    .reduce((byGame, row) => {
      const player = {
        id: row.id,
        name: row.name,
        initials: initialsOf(row.name),
        subtitle: `NTRP ${formatRating(row.rating)} · ${row.district}`,
        isHost: row.is_host === 1,
      };
      return byGame.set(row.game_id, [...(byGame.get(row.game_id) ?? []), player]);
    }, new Map<string, readonly OtherPlayer[]>());
}

/** The names on an open game's card. The host is already shown there. */
function joinedNames(others: readonly OtherPlayer[] = []): readonly string[] {
  return others.filter((player) => !player.isHost).map((player) => player.name);
}

function spotsOpenIn(row: GameRow): number {
  return Math.max(0, row.spots - row.taken);
}

function hasStarted(row: GameRow, now: Date): boolean {
  return new Date(row.starts_at).getTime() <= now.getTime();
}

function toOpenGame(
  row: GameRow,
  viewerId: string,
  today: IsoDate,
  timeZone: string,
  others: readonly OtherPlayer[] | undefined,
): OpenGame | undefined {
  if (row.is_invite === 1) return undefined;
  const { date, time } = toWallClock(new Date(row.starts_at), timeZone);
  const day = dayOfDate(date, today);
  if (day === undefined) return undefined;

  const isMine = row.host_id === viewerId;
  return openGameSchema.parse({
    id: row.id,
    hostName: isMine ? 'You' : row.host_name,
    hostInitials: isMine ? 'You' : initialsOf(row.host_name),
    rating: row.rating,
    format: row.format,
    day,
    time,
    court: row.court,
    district: row.district,
    spotsOpen: spotsOpenIn(row),
    isMine,
    isJoined: row.joined === 1,
    joinedBy: joinedNames(others),
  });
}

// A game in another city looks the same as one that does not exist.
function findGameRow(viewerId: string, cityId: number, gameId: string): GameRow | undefined {
  const row = db
    .prepare(
      `${selectGames} WHERE games.id = ? AND courts.city_id = ? AND games.cancelled_at IS NULL`,
    )
    .get(viewerId, gameId, cityId);
  return row && gameRowSchema.parse(row);
}

function requireGame(viewerId: string, cityId: number, gameId: string): GameRow {
  const row = findGameRow(viewerId, cityId, gameId);
  // A game agreed in a chat is managed from the chat, not through the open games.
  if (row === undefined || row.is_invite === 1) {
    throw new DomainError('notFound', { message: 'This game no longer exists.' });
  }
  return row;
}

function requireOpenGame(
  viewerId: string,
  city: CityRef,
  gameId: string,
  today: IsoDate,
): OpenGame {
  const row = requireGame(viewerId, city.id, gameId);
  const others = othersIn([row], viewerId).get(gameId);
  const game = toOpenGame(row, viewerId, today, city.timezone, others);
  if (game === undefined) {
    throw new DomainError('notFound', { message: 'This game is no longer listed.' });
  }
  return game;
}

function participationIn(viewerId: string, cityId: number, gameId: string): Participation {
  const row = requireGame(viewerId, cityId, gameId);
  return participationSchema.parse({
    id: row.id,
    isJoined: row.joined === 1,
    spotsOpen: spotsOpenIn(row),
    joinedBy: joinedNames(othersIn([row], viewerId).get(gameId)),
  });
}

/** Games from now until the end of the week the finder covers, soonest first. */
export function listOpenGames(user: User, now: Date = new Date()): readonly OpenGame[] {
  const { city } = requireProfile(user);
  const today = todayIn(now, city.timezone);
  const until = zonedToUtc(addDays(today, finderDays + 1), '00:00', city.timezone).toISOString();
  const rows = db
    .prepare(
      `${selectGames} WHERE courts.city_id = ? AND games.cancelled_at IS NULL
         AND games.starts_at >= ? AND games.starts_at < ?
       ORDER BY games.starts_at`,
    )
    .all(user.id, city.id, now.toISOString(), until);

  const games = z.array(gameRowSchema).parse(rows);
  const others = othersIn(games, user.id);
  return games.flatMap(
    (row) => toOpenGame(row, user.id, today, city.timezone, others.get(row.id)) ?? [],
  );
}

/** Refuses a time the host already plays, which also keeps one player from filling the list. */
export function createGame(user: User, input: NewGame, now: Date = new Date()): OpenGame {
  const { city } = requireProfile(user);
  const court = db
    .prepare('SELECT id FROM courts WHERE city_id = ? AND name = ? AND removed_at IS NULL')
    .get(city.id, input.court);
  if (court === undefined) {
    throw new DomainError('validation', {
      fieldErrors: { court: 'Choose a court from the list.' },
    });
  }

  const today = todayIn(now, city.timezone);
  const startsAt = zonedToUtc(dateForDay(input.day, today), input.time, city.timezone);
  if (startsAt.getTime() <= now.getTime()) {
    throw new DomainError('validation', {
      fieldErrors: { time: 'Choose a time that has not passed.' },
    });
  }

  const id = randomUUID();
  transaction(db, () => {
    refuseClash(user.id, city, { startsAt, durationMinutes: input.durationMinutes });
    db.prepare(
      `INSERT INTO games (id, host_id, court_id, starts_at, duration_minutes, format, rating, spots, looking_for, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      user.id,
      z.number().parse(court.id),
      startsAt.toISOString(),
      input.durationMinutes,
      input.format,
      input.rating,
      spotsByFormat[input.format],
      input.lookingFor,
      input.note.trim(),
      now.toISOString(),
    );
  });
  return requireOpenGame(user.id, city, id, today);
}

type AgreedGame = Readonly<{
  hostId: string;
  guestId: string;
  courtId: number;
  startsAt: Date;
  durationMinutes: number;
  rating: number;
}>;

/**
 * The game two players agreed in a chat: the proposer hosts, the other player has the one spot.
 * Part of the caller's transaction. Only the invite points at it, which keeps it out of the lists.
 */
export function insertAgreedGame(
  { hostId, guestId, courtId, startsAt, durationMinutes, rating }: AgreedGame,
  now: Date,
): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO games (id, host_id, court_id, starts_at, duration_minutes, format, rating, spots, looking_for, note, created_at)
     VALUES (?, ?, ?, ?, ?, 'singles', ?, 1, 'nearLevel', '', ?)`,
  ).run(id, hostId, courtId, startsAt.toISOString(), durationMinutes, rating, now.toISOString());
  db.prepare('INSERT INTO game_participants (game_id, user_id, joined_at) VALUES (?, ?, ?)').run(
    id,
    guestId,
    now.toISOString(),
  );
  return id;
}

/** Takes the game off the lists. When players joined it is cancelled, and they are told. */
export function deleteGame(user: User, gameId: string, now: Date = new Date()): void {
  const { city } = requireProfile(user);
  transaction(db, () => {
    const game = requireGame(user.id, city.id, gameId);
    if (game.host_id !== user.id) {
      throw new DomainError('forbidden', { message: 'Only the host can remove this game.' });
    }
    if (hasStarted(game, now)) {
      throw new DomainError('conflict', { message: 'This game has already started.' });
    }
    if (game.taken > 0) cancelGame(gameId, { actorId: user.id, cancelledBy: user.id }, now);
    else db.prepare('DELETE FROM games WHERE id = ?').run(gameId);
  });
}

/** Taking a spot is one statement, so two players cannot both get the last one. The host is told. */
export function joinGame(user: User, gameId: string, now: Date = new Date()): Participation {
  const { city } = requireProfile(user);

  transaction(db, () => {
    const game = requireGame(user.id, city.id, gameId);
    if (game.host_id === user.id) {
      throw new DomainError('conflict', { message: 'You are hosting this game.' });
    }
    if (hasStarted(game, now)) {
      throw new DomainError('conflict', { message: 'This game has already started.' });
    }
    if (game.joined === 1) return;

    const { changes } = db
      .prepare(
        `INSERT INTO game_participants (game_id, user_id, joined_at)
         SELECT ?, ?, ?
         WHERE (SELECT COUNT(*) FROM game_participants WHERE game_id = ?) <
               (SELECT spots FROM games WHERE id = ?)`,
      )
      .run(gameId, user.id, now.toISOString(), gameId, gameId);
    if (changes === 0) throw new DomainError('conflict', { message: 'This game is full.' });
    tellHost(gameId, user.id, 'joined', now);
  });

  return participationIn(user.id, city.id, gameId);
}

export function leaveGame(user: User, gameId: string, now: Date = new Date()): Participation {
  const { city } = requireProfile(user);
  transaction(db, () => {
    const game = requireGame(user.id, city.id, gameId);
    if (game.joined === 0) return;
    if (hasStarted(game, now)) {
      throw new DomainError('conflict', { message: 'This game has already started.' });
    }
    db.prepare('DELETE FROM game_participants WHERE game_id = ? AND user_id = ?').run(
      gameId,
      user.id,
    );
    tellHost(gameId, user.id, 'left', now);
  });
  return participationIn(user.id, city.id, gameId);
}

const maxCalendarDays = 62;

const tournamentRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  date: isoDateSchema,
  venue: z.string(),
});

function toCalendarEvent(
  row: GameRow,
  viewerId: string,
  timeZone: string,
  now: Date,
  others: readonly OtherPlayer[] = [],
): CalendarEvent | undefined {
  const startsAt = new Date(row.starts_at);
  const { date, time } = toWallClock(startsAt, timeZone);
  const format = gameFormatLabels[row.format];
  const endsAt = endOf({ startsAt, durationMinutes: row.duration_minutes }).toISOString();
  const base = { id: row.id, date, time, endsAt, court: row.court };
  const people = {
    players: others,
    ...(row.is_invite === 0 && { spotsOpen: spotsOpenIn(row) }),
  };

  if (row.host_id === viewerId) {
    return calendarEventSchema.parse({
      ...base,
      ...people,
      kind: 'game',
      title: row.is_invite === 1 ? (row.guest_name ?? deletedPlayerName) : `${format} game`,
      confirmed: row.is_invite === 1 || row.taken > 0,
      canLeave: false,
      canCancel: row.is_invite === 0 && !hasStarted(row, now),
    });
  }
  if (row.joined === 1) {
    return calendarEventSchema.parse({
      ...base,
      ...people,
      kind: 'game',
      title: row.host_name,
      confirmed: true,
      canLeave: row.is_invite === 0 && !hasStarted(row, now),
      canCancel: false,
    });
  }
  if (row.is_invite === 1 || row.taken >= row.spots || hasStarted(row, now)) return undefined;
  return calendarEventSchema.parse({ ...base, kind: 'open', host: row.host_name, format });
}

/** The viewer's games, other players' games that can still be joined, and tournaments, for `from` to `to`. */
export function listCalendarEvents(
  user: User,
  from: IsoDate,
  to: IsoDate,
  now: Date = new Date(),
): readonly CalendarEvent[] {
  const { city } = requireProfile(user);
  const spanDays = daysBetween(from, to);
  if (spanDays < 0 || spanDays > maxCalendarDays) {
    throw new DomainError('validation', {
      fieldErrors: { to: 'Choose a range of up to two months.' },
    });
  }

  const gameRows = db
    .prepare(
      `${selectGames} WHERE courts.city_id = ? AND games.cancelled_at IS NULL
         AND games.starts_at >= ? AND games.starts_at < ?
       ORDER BY games.starts_at`,
    )
    .all(
      user.id,
      city.id,
      zonedToUtc(from, '00:00', city.timezone).toISOString(),
      endOfDayUtc(to, city.timezone).toISOString(),
    );
  const tournamentRows = db
    .prepare(
      `SELECT tournaments.id, tournaments.name, tournaments.date, courts.name AS venue
       FROM tournaments JOIN courts ON courts.id = tournaments.court_id
       WHERE courts.city_id = ? AND tournaments.date >= ? AND tournaments.date <= ?`,
    )
    .all(city.id, from, to);

  const games = z.array(gameRowSchema).parse(gameRows);
  const others = othersIn(games, user.id);
  const gameEvents = games.flatMap(
    (row) => toCalendarEvent(row, user.id, city.timezone, now, others.get(row.id)) ?? [],
  );
  const tournaments = z
    .array(tournamentRowSchema)
    .parse(tournamentRows)
    .map((row) => calendarEventSchema.parse({ ...row, kind: 'tournament' }));
  return [...gameEvents, ...tournaments];
}
