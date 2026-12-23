import 'server-only';
import { z } from 'zod';
import { formatInviteDay } from '@/entities/conversation';
import type { Clash, clashCheckSchema } from '@/entities/game';
import type { Player } from '@/entities/player';
import type { User } from '@/entities/user';
import { gameDurations } from '@/shared/config';
import { toWallClock, zonedToUtc } from '@/shared/lib';
import { db } from '../db';
import { DomainError } from '../http';
import { requireProfile } from '../profiles';

const minuteMs = 60_000;
const longestGameMs = Math.max(...gameDurations) * minuteMs;

const candidateRowSchema = z.object({
  court: z.string(),
  starts_at: z.string(),
  duration_minutes: z.number(),
});

type Slot = Readonly<{ startsAt: Date; durationMinutes: number }>;

export function endOf({ startsAt, durationMinutes }: Slot): Date {
  return new Date(startsAt.getTime() + durationMinutes * minuteMs);
}

/**
 * The first of the player's own games in their city (hosted or joined, open or agreed in a chat)
 * that overlaps the slot. A cancelled game frees its time. A game that ends exactly when the slot starts does not clash.
 */
export function findClash(userId: string, cityId: number, slot: Slot): Clash | undefined {
  const start = slot.startsAt.getTime();
  const end = endOf(slot).getTime();
  // Narrowed by start time in SQL, then compared exactly here, so no date arithmetic runs in SQLite.
  const rows = db
    .prepare(
      `SELECT courts.name AS court, games.starts_at, games.duration_minutes
       FROM games
       JOIN courts ON courts.id = games.court_id
       WHERE courts.city_id = $city AND games.cancelled_at IS NULL
         AND games.starts_at > $earliest AND games.starts_at < $end
         AND (games.host_id = $user OR EXISTS (
           SELECT 1 FROM game_participants
           WHERE game_participants.game_id = games.id AND game_participants.user_id = $user))
       ORDER BY games.starts_at`,
    )
    .all({
      city: cityId,
      user: userId,
      earliest: new Date(start - longestGameMs).toISOString(),
      end: new Date(end).toISOString(),
    });

  const clash = z
    .array(candidateRowSchema)
    .parse(rows)
    .map((row) => ({
      court: row.court,
      startsAt: new Date(row.starts_at),
      durationMinutes: row.duration_minutes,
    }))
    .find((game) => endOf(game).getTime() > start);

  return (
    clash && {
      court: clash.court,
      startsAt: clash.startsAt.toISOString(),
      endsAt: endOf(clash).toISOString(),
    }
  );
}

/** Throws a `conflict` that names the game when the player already plays during the slot. */
export function refuseClash(
  userId: string,
  city: Pick<Player['city'], 'id' | 'timezone'>,
  slot: Slot,
): void {
  const clash = findClash(userId, city.id, slot);
  if (clash === undefined) return;
  const start = toWallClock(new Date(clash.startsAt), city.timezone);
  const end = toWallClock(new Date(clash.endsAt), city.timezone);
  throw new DomainError('conflict', {
    message: `You already have a game then: ${formatInviteDay(start.date)} · ${start.time}–${end.time} at ${clash.court}.`,
  });
}

/** The viewer's own game that overlaps a time they are thinking of, read in their city's zone. */
export function findViewerClash(
  user: User,
  { date, time, durationMinutes }: z.infer<typeof clashCheckSchema>,
): Clash | undefined {
  const { city } = requireProfile(user);
  const startsAt = zonedToUtc(date, time, city.timezone);
  return findClash(user.id, city.id, { startsAt, durationMinutes });
}
