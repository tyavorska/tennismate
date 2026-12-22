import { z } from 'zod';
import { clockTimeSchema, isoDateSchema } from '@/shared/lib';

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
