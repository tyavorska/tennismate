import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { formatInviteDay, gameCancelledText } from '@/entities/conversation';
import { formatTimeRange, toWallClock } from '@/shared/lib';
import { db } from '../db';
import { postFor } from './messages';

const minuteMs = 60_000;

const gameSchema = z.object({
  host_id: z.string(),
  starts_at: z.string(),
  duration_minutes: z.number(),
  court: z.string(),
  timezone: z.string(),
});
type Game = z.infer<typeof gameSchema>;

const hostNews = {
  joined: 'I joined your game',
  left: 'I left your game',
} as const;

function findGame(gameId: string): Game {
  const row = db
    .prepare(
      `SELECT games.host_id, games.starts_at, games.duration_minutes, courts.name AS court,
              cities.timezone
       FROM games JOIN courts ON courts.id = games.court_id
       JOIN cities ON cities.id = courts.city_id WHERE games.id = ?`,
    )
    .get(gameId);
  return gameSchema.parse(row);
}

/** "Tue 3 Nov · 18:30–20:00 at Park Jordana". Two players can share several games in one chat. */
function describe({ starts_at, duration_minutes, court, timezone }: Game): string {
  const startsAt = new Date(starts_at);
  const endsAt = new Date(startsAt.getTime() + duration_minutes * minuteMs).toISOString();
  const { date, time } = toWallClock(startsAt, timezone);
  return `${formatInviteDay(date)} · ${formatTimeRange(time, endsAt, timezone)} at ${court}`;
}

/** Tells the host, in the chat with the player, that the player joined or left. */
export function tellHost(
  gameId: string,
  playerId: string,
  change: keyof typeof hostNews,
  now: Date,
): void {
  const game = findGame(gameId);
  postFor(playerId, game.host_id, `${hostNews[change]}: ${describe(game)}`, now);
}

type Cancel = Readonly<{
  /** Who the message is from. */
  actorId: string;
  /** Who the card names, or nothing when that account is being deleted. */
  cancelledBy: string | null;
}>;

/** Marks the game cancelled and tells everyone else in it: a chat message and a notification row. */
export function cancelGame(gameId: string, { actorId, cancelledBy }: Cancel, now: Date): void {
  const game = findGame(gameId);
  const timestamp = now.toISOString();
  db.prepare('UPDATE games SET cancelled_at = ?, cancelled_by = ? WHERE id = ?').run(
    timestamp,
    cancelledBy,
    gameId,
  );

  const participants = db
    .prepare('SELECT user_id FROM game_participants WHERE game_id = ? ORDER BY joined_at')
    .all(gameId)
    .map((row) => z.string().parse(row.user_id));
  for (const playerId of [game.host_id, ...participants]) {
    if (playerId === actorId) continue;
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, game_id, actor_id, created_at)
       VALUES (?, ?, 'game_cancelled', ?, ?, ?)`,
    ).run(randomUUID(), playerId, gameId, actorId, timestamp);
    postFor(actorId, playerId, `${gameCancelledText}: ${describe(game)}`, now);
  }
}
