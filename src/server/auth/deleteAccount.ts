import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { gameCancelledText } from '@/entities/conversation';
import type { User } from '@/entities/user';
import { db } from '../db/db';
import { transaction } from '../db/transaction';
import { verifyPassword } from './password';
import { findUserByEmail } from './users';

const noPasswordHash = '!';

const agreedGameSchema = z.object({
  conversation_id: z.string(),
  game_id: z.string(),
  other_id: z.string(),
});

/**
 * Cancels the confirmed games the player agreed in a chat and has not played yet. The other player
 * gets the same "Game cancelled" message and notification row as for any other cancel.
 * `cancelled_by` stays empty, because there is no name left to show.
 */
function cancelAgreedGames(userId: string, timestamp: string): void {
  const rows = db
    .prepare(
      `SELECT conversation_id, game_id,
              CASE WHEN proposer_id = $user THEN invitee_id ELSE proposer_id END AS other_id
       FROM game_invites
       WHERE (proposer_id = $user OR invitee_id = $user) AND status = 'accepted'
         AND game_id IS NOT NULL AND starts_at > $now`,
    )
    .all({ user: userId, now: timestamp });

  for (const game of z.array(agreedGameSchema).parse(rows)) {
    db.prepare('UPDATE games SET cancelled_at = ? WHERE id = ?').run(timestamp, game.game_id);
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, game_id, actor_id, created_at)
       VALUES (?, ?, 'game_cancelled', ?, ?, ?)`,
    ).run(randomUUID(), game.other_id, game.game_id, userId, timestamp);
    db.prepare(
      `INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), game.conversation_id, userId, randomUUID(), gameCancelledText, timestamp);
  }
}

/**
 * Deletes the account after checking the password. Returns `false` for a wrong password and
 * changes nothing. Confirmed games still to be played are cancelled. The profile, saved players,
 * calendar notes, games the person hosted, their place in other games, open invites and sessions
 * are removed. The `users` row stays as an anonymous tombstone (`deleted_at`, no email, a hash no
 * password matches), so conversations keep their history and show the other player a deleted account.
 */
export async function deleteAccount(
  user: User,
  password: string,
  now: Date = new Date(),
): Promise<boolean> {
  const row = findUserByEmail(user.email);
  if (row === undefined || row.id !== user.id) return false;
  if (!(await verifyPassword(password, row.password_hash))) return false;

  const timestamp = now.toISOString();
  transaction(db, () => {
    cancelAgreedGames(user.id, timestamp);
    db.prepare(
      `UPDATE game_invites SET status = 'cancelled', responded_at = ?
       WHERE (proposer_id = ? OR invitee_id = ?)
         AND status IN ('pending', 'accepted') AND starts_at > ?`,
    ).run(timestamp, user.id, user.id, timestamp);
    // The games cancelled just now stay, because the other player's notification points at them.
    db.prepare('DELETE FROM games WHERE host_id = ? AND cancelled_at IS NOT ?').run(
      user.id,
      timestamp,
    );
    db.prepare('DELETE FROM game_participants WHERE user_id = ?').run(user.id);
    db.prepare('DELETE FROM saved_players WHERE user_id = ? OR player_id = ?').run(
      user.id,
      user.id,
    );
    db.prepare('DELETE FROM day_notes WHERE user_id = ?').run(user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    db.prepare('DELETE FROM profiles WHERE user_id = ?').run(user.id);
    db.prepare('UPDATE users SET email = ?, password_hash = ?, deleted_at = ? WHERE id = ?').run(
      `deleted-${user.id}@deleted.invalid`,
      noPasswordHash,
      timestamp,
      user.id,
    );
  });
  return true;
}
