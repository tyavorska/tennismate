// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { User } from '@/entities/user';
import { isoDateSchema } from '@/shared/lib';
import { db } from '../db';
import { addCity } from '../testing/cities';
import { createPlayer, krakowId } from '../testing/players';
import { findClash, findViewerClash } from './clashes';

function newEmail(name: string): string {
  return `${name}.${randomUUID().slice(0, 8)}@example.com`;
}

function courtIn(cityId: number): Readonly<{ id: number; name: string }> {
  const row = db
    .prepare('SELECT id, name FROM courts WHERE city_id = ? AND removed_at IS NULL LIMIT 1')
    .get(cityId);
  return z.object({ id: z.number(), name: z.string() }).parse(row);
}

function hostGame(host: User, startsAt: string, durationMinutes = 90, cityId = krakowId()): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO games (id, host_id, court_id, starts_at, duration_minutes, format, rating, spots, looking_for, note, created_at)
     VALUES (?, ?, ?, ?, ?, 'singles', 3.5, 1, 'nearLevel', '', ?)`,
  ).run(id, host.id, courtIn(cityId).id, startsAt, durationMinutes, new Date().toISOString());
  return id;
}

function join(user: User, gameId: string): void {
  db.prepare('INSERT INTO game_participants (game_id, user_id, joined_at) VALUES (?, ?, ?)').run(
    gameId,
    user.id,
    new Date().toISOString(),
  );
}

function slot(startsAt: string, durationMinutes = 90) {
  return { startsAt: new Date(startsAt), durationMinutes };
}

describe('findClash', () => {
  it('finds a hosted game that overlaps, with its court and end', async () => {
    const ana = await createPlayer(newEmail('ana'));
    hostGame(ana, '2026-11-12T09:00:00.000Z');

    expect(findClash(ana.id, krakowId(), slot('2026-11-12T10:00:00.000Z'))).toEqual({
      court: courtIn(krakowId()).name,
      startsAt: '2026-11-12T09:00:00.000Z',
      endsAt: '2026-11-12T10:30:00.000Z',
    });
  });

  it('lets games follow each other with no gap', async () => {
    const ana = await createPlayer(newEmail('ana'));
    hostGame(ana, '2026-11-12T09:00:00.000Z', 90);

    expect(findClash(ana.id, krakowId(), slot('2026-11-12T10:30:00.000Z'))).toBeUndefined();
    expect(findClash(ana.id, krakowId(), slot('2026-11-12T07:30:00.000Z'))).toBeUndefined();
  });

  it('counts a single minute of overlap at either end', async () => {
    const ana = await createPlayer(newEmail('ana'));
    hostGame(ana, '2026-11-12T09:00:00.000Z', 60);

    expect(findClash(ana.id, krakowId(), slot('2026-11-12T09:59:00.000Z'))).toBeDefined();
    expect(findClash(ana.id, krakowId(), slot('2026-11-12T07:31:00.000Z'))).toBeDefined();
  });

  it('finds a two-hour game that started well before the slot', async () => {
    const ana = await createPlayer(newEmail('ana'));
    hostGame(ana, '2026-11-12T08:00:00.000Z', 120);

    expect(findClash(ana.id, krakowId(), slot('2026-11-12T09:30:00.000Z', 60))).toBeDefined();
  });

  it('counts a game the player joined', async () => {
    const ana = await createPlayer(newEmail('ana'));
    const ben = await createPlayer(newEmail('ben'));
    join(ben, hostGame(ana, '2026-11-12T09:00:00.000Z'));

    expect(findClash(ben.id, krakowId(), slot('2026-11-12T09:30:00.000Z'))).toBeDefined();
  });

  it("ignores other players' games", async () => {
    const ana = await createPlayer(newEmail('ana'));
    const ben = await createPlayer(newEmail('ben'));
    hostGame(ana, '2026-11-12T09:00:00.000Z');

    expect(findClash(ben.id, krakowId(), slot('2026-11-12T09:30:00.000Z'))).toBeUndefined();
  });

  it('ignores games in another city', async () => {
    const ana = await createPlayer(newEmail('ana'));
    const gdansk = addCity(`clash-${randomUUID().slice(0, 8)}`);
    hostGame(ana, '2026-11-12T09:00:00.000Z', 90, gdansk.id);

    expect(findClash(ana.id, krakowId(), slot('2026-11-12T09:30:00.000Z'))).toBeUndefined();
  });
});

describe('findViewerClash', () => {
  it("reads the day and time on the clocks of the viewer's city", async () => {
    const ana = await createPlayer(newEmail('ana'));
    // 10:00 in Kraków in November is 09:00 UTC.
    hostGame(ana, '2026-11-12T09:00:00.000Z');

    const check = (time: string) =>
      findViewerClash(ana, {
        date: isoDateSchema.parse('2026-11-12'),
        time,
        durationMinutes: 60,
      });

    expect(check('10:30')).toBeDefined();
    expect(check('11:30')).toBeUndefined();
  });
});
