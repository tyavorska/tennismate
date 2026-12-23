import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db';

// Nothing here opens a transaction or checks who may write: both are up to the caller.

export function findOrCreateConversation(userId: string, recipientId: string, now: Date): string {
  const [userA, userB] = [userId, recipientId].toSorted();
  const existing = db
    .prepare('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?')
    .get(userA, userB);
  if (existing !== undefined) return z.object({ id: z.string() }).parse(existing).id;

  const id = randomUUID();
  db.prepare('INSERT INTO conversations (id, user_a, user_b, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    userA,
    userB,
    now.toISOString(),
  );
  const addMember = db.prepare(
    'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)',
  );
  addMember.run(id, userId);
  addMember.run(id, recipientId);
  return id;
}

function saveMessage(
  conversationId: string,
  senderId: string,
  clientMessageId: string,
  text: string,
  now: Date,
): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO messages (id, conversation_id, sender_id, client_message_id, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, conversationId, senderId, clientMessageId, text, now.toISOString());
  return id;
}

/** A message the player wrote in the chat, so they have read everything before it. */
export function insertMessage(
  conversationId: string,
  senderId: string,
  clientMessageId: string,
  text: string,
  now: Date,
): string {
  const id = saveMessage(conversationId, senderId, clientMessageId, text, now);
  db.prepare(
    'UPDATE conversation_members SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?',
  ).run(id, conversationId, senderId);
  return id;
}

/**
 * A message sent in the player's name from outside the chat. Their read position stays, because
 * they may not have seen what the other player wrote. The realtime process delivers it.
 */
export function postFor(senderId: string, recipientId: string, text: string, now: Date): void {
  const conversationId = findOrCreateConversation(senderId, recipientId, now);
  const id = saveMessage(conversationId, senderId, randomUUID(), text, now);
  db.prepare('INSERT INTO message_deliveries (message_id) VALUES (?)').run(id);
}
