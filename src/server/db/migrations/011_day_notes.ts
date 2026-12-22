import 'server-only';
import type { Migration } from './migration';

/** A player's private note for a day in their calendar. A day without a note has no row. */
export const dayNotes: Migration = {
  version: 11,
  name: 'day_notes',
  up: (database) => {
    database.exec(`
      CREATE TABLE day_notes (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        text TEXT NOT NULL CHECK (text <> ''),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, date)
      );
    `);
  },
};
