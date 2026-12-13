import { z } from 'zod';
import { gameDurationSchema } from '@/shared/config';
import { clockTimeSchema, isoDateSchema } from '@/shared/lib';

/** A time a player is thinking of playing, in their city: the day, the start and how long. */
export const clashCheckSchema = z.object({
  date: isoDateSchema,
  time: clockTimeSchema,
  durationMinutes: z.coerce.number().pipe(gameDurationSchema),
});
export type ClashCheck = z.infer<typeof clashCheckSchema>;

/** One of the viewer's own games that overlaps the time they asked about. */
export const clashSchema = z.object({
  court: z.string().min(1),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
});
export type Clash = Readonly<z.infer<typeof clashSchema>>;

export const clashResultSchema = z.object({ clash: clashSchema.nullable() });
export type ClashResult = Readonly<z.infer<typeof clashResultSchema>>;
