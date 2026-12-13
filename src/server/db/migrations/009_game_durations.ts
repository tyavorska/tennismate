import 'server-only';
import type { Migration } from './migration';

/**
 * How long a game lasts, so two games of one player can be checked for a clash. Players choose
 * 60, 90 or 120 minutes. Games and invites that exist become 90 minutes.
 */
export const gameDurations: Migration = {
  version: 9,
  name: 'game_durations',
  up: (database) => {
    database.exec(`
      ALTER TABLE games ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 90
        CHECK (duration_minutes IN (60, 90, 120));
      ALTER TABLE game_invites ADD COLUMN duration_minutes INTEGER NOT NULL DEFAULT 90
        CHECK (duration_minutes IN (60, 90, 120));
    `);
  },
};
