import 'server-only';
import type { Migration } from './migration';

/**
 * Messages the web process wrote, such as "I joined your game". It cannot reach a socket, so the
 * realtime process picks them up here, pushes them to the open tabs and removes the row.
 */
export const messageDeliveries: Migration = {
  version: 12,
  name: 'message_deliveries',
  up: (database) => {
    database.exec(`
      CREATE TABLE message_deliveries (
        message_id TEXT PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE
      );
    `);
  },
};
