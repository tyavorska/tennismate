import { z } from 'zod';
import { clockTimeSchema, isoDateSchema } from '@/shared/lib';

/** Another player in one of the viewer's games, with what a chat with them needs. No email. */
export const gamePlayerSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  initials: z.string().min(1),
  subtitle: z.string().min(1),
});
export type GamePlayer = Readonly<z.infer<typeof gamePlayerSchema>>;

export const calendarEventSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('game'),
    date: isoDateSchema,
    time: clockTimeSchema,
    endsAt: z.iso.datetime(),
    title: z.string().min(1),
    court: z.string().min(1),
    confirmed: z.boolean(),
    /** True for a joined open game that has not started. A game agreed in a chat is cancelled there. */
    canLeave: z.boolean(),
    /** True for an open game the viewer hosts that has not started, also when others joined. */
    canCancel: z.boolean(),
    /** Everyone else in the game. */
    players: z.array(gamePlayerSchema).readonly(),
    /** Spots left in an open game. Absent for a game two players agreed in a chat. */
    spotsOpen: z.number().int().nonnegative().optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('tournament'),
    date: isoDateSchema,
    name: z.string().min(1),
    venue: z.string().min(1),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('open'),
    date: isoDateSchema,
    time: clockTimeSchema,
    endsAt: z.iso.datetime(),
    host: z.string().min(1),
    court: z.string().min(1),
    format: z.string().min(1),
  }),
]);
export type CalendarEvent = Readonly<z.infer<typeof calendarEventSchema>>;
