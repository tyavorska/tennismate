import { z } from 'zod';

/** How long a game can be, in minutes. Shared by open games and chat invites. */
export const gameDurations = [60, 90, 120] as const;

export const defaultGameDuration = 90 satisfies (typeof gameDurations)[number];

export const gameDurationSchema = z.literal(gameDurations);
export type GameDuration = z.infer<typeof gameDurationSchema>;
