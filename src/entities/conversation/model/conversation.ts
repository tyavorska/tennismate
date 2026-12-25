import { z } from 'zod';
import { gameDurationSchema } from '@/shared/config';
import { calendarDateSchema, clockTimeSchema } from '@/shared/lib';

export const maxMessageLength = 2000;

/** The message the other player gets when a confirmed game is cancelled. */
export const gameCancelledText = 'Game cancelled';

export const messageTextSchema = z
  .string()
  .trim()
  .min(1, 'Write a message')
  .max(maxMessageLength, `Messages are at most ${maxMessageLength} characters`);

/** What a player proposes: a court of their city, a day and a time there, and how long. */
export const newInviteSchema = z.object({
  court: z.string().trim().min(1).max(100),
  date: calendarDateSchema,
  time: clockTimeSchema,
  durationMinutes: gameDurationSchema,
});
export type NewInvite = z.infer<typeof newInviteSchema>;

/** `expired` is worked out from the time: a pending invite whose time has passed. */
export const inviteStatusSchema = z.enum([
  'pending',
  'accepted',
  'declined',
  'cancelled',
  'expired',
]);
export type InviteStatus = z.infer<typeof inviteStatusSchema>;

/** A "let's play" invite as it stands now. The day and time are in the city of both players. */
export const inviteSchema = z.object({
  id: z.uuid(),
  status: inviteStatusSchema,
  proposerId: z.uuid(),
  court: z.string().min(1),
  date: calendarDateSchema,
  time: clockTimeSchema,
  startsAt: z.iso.datetime(),
  durationMinutes: gameDurationSchema,
  endsAt: z.iso.datetime(),
  /** Set when the game was confirmed and then cancelled (the invite is `cancelled`). */
  gameCancelledAt: z.iso.datetime().optional(),
  /** Who cancelled the confirmed game, unless that account was deleted since. */
  cancelledBy: z.uuid().optional(),
});
export type Invite = Readonly<z.infer<typeof inviteSchema>>;

/** The next game both players are in, agreed in the chat or joined as an open game. */
export const planSchema = z.object({
  court: z.string().min(1),
  date: calendarDateSchema,
  time: clockTimeSchema,
  endsAt: z.iso.datetime(),
});
export type Plan = Readonly<z.infer<typeof planSchema>>;

export const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  senderId: z.uuid(),
  clientMessageId: z.uuid(),
  text: z.string().min(1),
  /** Set when the message is a "let's play" invite. */
  invite: inviteSchema.optional(),
  sentAt: z.iso.datetime(),
});
export type Message = Readonly<z.infer<typeof messageSchema>>;

/** Who a chat is with. Holds no email and no coordinates. */
export const chatPartnerSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  initials: z.string().min(1),
  subtitle: z.string().min(1),
  /** The account was deleted. The history stays, but nothing can be sent. */
  isDeleted: z.boolean().optional(),
});
export type ChatPartner = Readonly<z.infer<typeof chatPartnerSchema>>;

/** One conversation as the signed-in player sees it. */
export const conversationSchema = z.object({
  id: z.uuid(),
  partner: chatPartnerSchema,
  lastMessage: messageSchema,
  /** The next game they are both in, if any. */
  plan: planSchema.optional(),
  unreadCount: z.number().int().nonnegative(),
});
export type Conversation = Readonly<z.infer<typeof conversationSchema>>;

export function unreadConversations(conversations: readonly Conversation[]): number {
  return conversations.filter((conversation) => conversation.unreadCount > 0).length;
}
