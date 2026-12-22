import 'server-only';
import type { Migration } from './migration';

/**
 * A confirmed game can be cancelled. The row stays (`cancelled_at`, `cancelled_by`) so the chat card
 * keeps its meaning and later notifications can still name the court and time. `notifications` is
 * an outbox: a row is written in the same transaction as the change and `delivered_at` is set once a
 * sender (email, later) has delivered it.
 */
export const gameCancellations: Migration = {
  version: 10,
  name: 'game_cancellations',
  up: (database) => {
    database.exec(`
      ALTER TABLE games ADD COLUMN cancelled_at TEXT;
      ALTER TABLE games ADD COLUMN cancelled_by TEXT REFERENCES users(id) ON DELETE SET NULL;

      CREATE TABLE notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('game_cancelled')),
        game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        delivered_at TEXT
      );
      CREATE INDEX notifications_undelivered ON notifications(created_at) WHERE delivered_at IS NULL;
      CREATE INDEX notifications_user_id ON notifications(user_id);
    `);
  },
};
