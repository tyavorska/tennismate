import 'server-only';
import type { ChangePasswordRequest, User } from '@/entities/user';
import { db } from '../db/db';
import { transaction } from '../db/transaction';
import { hashPassword, verifyPassword } from './password';
import { hashToken } from './sessionToken';
import { findUserByEmail } from './users';

/**
 * Sets a new password after checking the current one. Returns `false` for a wrong current password
 * and changes nothing. Every other session of the account ends, so a device that knew the old
 * password is signed out; the session in `keepSessionToken` stays.
 */
export async function changePassword(
  user: User,
  { currentPassword, newPassword }: ChangePasswordRequest,
  keepSessionToken: string | undefined,
): Promise<boolean> {
  const row = findUserByEmail(user.email);
  if (row === undefined || row.id !== user.id) return false;
  if (!(await verifyPassword(currentPassword, row.password_hash))) return false;

  const passwordHash = await hashPassword(newPassword);
  const keptHash = keepSessionToken === undefined ? '' : hashToken(keepSessionToken);
  transaction(db, () => {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(user.id, keptHash);
  });
  return true;
}
