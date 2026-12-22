import { z } from 'zod';
import { isoDateSchema } from '@/shared/lib';

export const maxNoteLength = 500;

/** What a player types for a day. Blank text means the day has no note. */
export const noteTextSchema = z
  .string()
  .trim()
  .max(maxNoteLength, `Keep the note to ${maxNoteLength} characters or fewer.`);

export const noteUpdateSchema = z.object({ text: noteTextSchema.min(1, 'Write a note first.') });
export type NoteUpdate = z.infer<typeof noteUpdateSchema>;

/** A player's own note for a day in their calendar. No other player ever sees it. */
export const noteSchema = z.object({ date: isoDateSchema, text: z.string().min(1) });
export type Note = Readonly<z.infer<typeof noteSchema>>;
