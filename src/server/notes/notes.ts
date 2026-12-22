import 'server-only';
import { z } from 'zod';
import { noteSchema, type Note } from '@/entities/note';
import type { User } from '@/entities/user';
import type { IsoDate } from '@/shared/lib';
import { db } from '../db';

/** The player's own notes. They belong to the player and not to a city, so no city filter applies. */
export function listNotes(user: User): readonly Note[] {
  const rows = db
    .prepare('SELECT date, text FROM day_notes WHERE user_id = ? ORDER BY date')
    .all(user.id);
  return z.array(noteSchema).parse(rows);
}

export function saveNote(user: User, date: IsoDate, text: string, now: Date = new Date()): Note {
  db.prepare(
    `INSERT INTO day_notes (user_id, date, text, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, date) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
  ).run(user.id, date, text, now.toISOString());
  return noteSchema.parse({ date, text });
}

export function removeNote(user: User, date: IsoDate): void {
  db.prepare('DELETE FROM day_notes WHERE user_id = ? AND date = ?').run(user.id, date);
}
