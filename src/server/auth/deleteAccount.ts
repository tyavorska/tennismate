import 'server-only';
import { z } from 'zod';
import type { User } from '@/entities/user';
import { db } from '../db/db';
import { transaction } from '../db/transaction';
import { cancelGame, tellHost } from '../messages';
import { verifyPassword } from './password';
import { findUserByEmail } from './users';

const noPasswordHash = '!';

const upcomingGameSchema = z.object({ id: z.string(), hosts: z.number(), agreed: z.number() });

/**
 * Takes the player out of the games they have not played yet, and tells the others in the chat. A
 * game they host, or agreed with one other player, is cancelled. `cancelled_by` stays empty,
 * because there is no name left to show. In someone else's open game only their spot goes.
 */
function leaveUpcomingGames(userId: string, now: Date): void {
  const rows = db
    .prepare(
      `SELECT games.id, games.host_id = $user AS hosts,
              EXISTS (SELECT 1 FROM game_invites WHERE game_id = games.id) AS agreed
       FROM games
       WHERE games.cancelled_at IS NULL AND games.starts_at > $now
         AND (games.host_id = $user OR EXISTS (
           SELECT 1 FROM game_participants WHERE game_id = games.id AND user_id = $user))`,
    )
    .all({ user: userId, now: now.toISOString() });

  for (const game of z.array(upcomingGameSchema).parse(rows)) {
    if (game.hosts === 1 || game.agreed === 1) {
      cancelGame(game.id, { actorId: userId, cancelledBy: null }, now);
    } else {
      tellHost(game.id, userId, 'left', now);
    }
  }
}

/**
 * Deletes the account after checking the password. Returns `false` for a wrong password and
 * changes nothing. The players in games still to be played are told. The profile, saved players,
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
    leaveUpcomingGames(user.id, now);
    db.prepare(
      `UPDATE game_invites SET status = 'cancelled', responded_at = ?
       WHERE (proposer_id = ? OR invitee_id = ?)
         AND status IN ('pending', 'accepted') AND starts_at > ?`,
    ).run(timestamp, user.id, user.id, timestamp);
    // A cancelled game stays while another player's notification points at it, without its note.
    db.prepare(
      'DELETE FROM games WHERE host_id = ? AND id NOT IN (SELECT game_id FROM notifications)',
    ).run(user.id);
    db.prepare("UPDATE games SET note = '' WHERE host_id = ?").run(user.id);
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
