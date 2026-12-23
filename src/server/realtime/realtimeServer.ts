import 'server-only';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import type { z } from 'zod';
import {
  conversationEvents,
  inviteResponseRequestSchema,
  sendMessageRequestSchema,
  type ClientToServerEvents,
  type MessageNewEvent,
  type SendAck,
  type ServerToClientEvents,
} from '@/entities/conversation';
import type { User } from '@/entities/user';
import { sessionCookieName } from '@/shared/config';
import { findUserBySessionToken } from '../auth';
import {
  deliveriesOf,
  listPartnerIds,
  listWaitingMessages,
  removeWaitingMessage,
  respondToInvite,
  sendMessage,
} from '../conversations';
import { fieldErrorsFrom } from '../http';
import { getProfile } from '../profiles';
import { readCookie } from './cookies';
import { createPresence } from './presence';
import { toProblem } from './problem';
import { createSendLimit } from './sendLimit';

type SocketData = { user: User; token: string };
type RealtimeServer = Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>;
type RealtimeSocket = Socket<ClientToServerEvents, ServerToClientEvents, never, SocketData>;

const maxPayloadBytes = 16 * 1024;
const defaultSessionCheckMs = 30_000;
const defaultDeliveryMs = 1_000;

export function userRoom(userId: string): string {
  return `user:${userId}`;
}

/**
 * Attaches the messaging server to an HTTP server. Players are identified by the session cookie
 * of the handshake. Each player has one room, so every open tab receives their messages.
 *
 * Signing out, a new password and deleting the account happen in the web process, which cannot
 * reach a socket. So the session is looked up again before every request and every delivery, and
 * every `sessionCheckMs` for tabs where nothing happens. For the same reason, messages the web
 * process writes wait in the database, and are pushed every `deliveryMs`.
 */
export function createRealtimeServer(
  httpServer: HttpServer,
  {
    allowedOrigin,
    sessionCheckMs = defaultSessionCheckMs,
    deliveryMs = defaultDeliveryMs,
  }: Readonly<{ allowedOrigin: string; sessionCheckMs?: number; deliveryMs?: number }>,
): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer, {
    cors: { origin: allowedOrigin, credentials: true },
    maxHttpBufferSize: maxPayloadBytes,
  });
  const presence = createPresence();
  const sendLimit = createSendLimit();

  io.use((socket, next) => {
    const token = readCookie(socket.handshake.headers.cookie, sessionCookieName);
    const user = token === undefined ? undefined : findUserBySessionToken(token);
    // Messaging needs a city, so a player without a profile cannot connect.
    if (token === undefined || user === undefined || getProfile(user) === undefined) {
      next(new Error('unauthenticated'));
      return;
    }
    socket.data.user = user;
    socket.data.token = token;
    next();
  });

  /** Closes the socket when its session has ended. The client then asks the player to sign in. */
  function closeIfSignedOut(socket: RealtimeSocket): void {
    if (findUserBySessionToken(socket.data.token) === undefined) socket.disconnect(true);
  }

  /** The player's open tabs, after closing those whose session has ended. */
  function tabsOf(userId: string): ReturnType<RealtimeServer['to']> {
    const { adapter, sockets } = io.of('/');
    for (const socketId of [...(adapter.rooms.get(userRoom(userId)) ?? [])]) {
      const socket = sockets.get(socketId);
      if (socket !== undefined) closeIfSignedOut(socket);
    }
    return io.to(userRoom(userId));
  }

  /** Logs and reports a failure instead of throwing, which would end the process for everyone. */
  function attempt(operation: string, work: () => void): void {
    try {
      work();
    } catch (error) {
      toProblem(error instanceof Error ? error : String(error), operation);
    }
  }

  function every(intervalMs: number, operation: string, work: () => void): void {
    const timer = setInterval(() => attempt(operation, work), intervalMs);
    httpServer.on('close', () => clearInterval(timer));
  }

  function deliver(messageId: string): void {
    const deliveries = deliveriesOf(messageId);
    // Closes the tabs of a player who just left first, so they are not shown as online.
    deliveries.forEach(({ otherId }) => tabsOf(otherId));
    for (const { playerId, otherId, event } of deliveries) {
      const tabs = tabsOf(playerId);
      tabs.emit(conversationEvents.messageNew, event);
      tabs.emit(conversationEvents.gamesChanged);
      tabs.emit(conversationEvents.presenceUpdate, {
        userId: otherId,
        online: presence.isOnline(otherId),
      });
    }
  }

  every(sessionCheckMs, 'session.check', () => {
    for (const socket of [...io.of('/').sockets.values()]) closeIfSignedOut(socket);
  });
  every(deliveryMs, 'message.deliver', () => {
    for (const messageId of listWaitingMessages()) {
      // Removed even when it fails, so one bad message cannot hold up the rest. It stays in the chat.
      attempt('message.deliver', () => deliver(messageId));
      removeWaitingMessage(messageId);
    }
  });

  function announce(userId: string, online: boolean): void {
    for (const partnerId of listPartnerIds(userId)) {
      tabsOf(partnerId).emit(conversationEvents.presenceUpdate, { userId, online });
    }
  }

  // Every request answers on its acknowledgement and never throws into the socket.
  function handleRequest<TSchema extends z.ZodType>(
    operation: string,
    socket: RealtimeSocket,
    schema: TSchema,
    payload: z.core.util.JSONType,
    acknowledge: ((ack: SendAck) => void) | undefined,
    work: (input: z.infer<TSchema>) => MessageNewEvent,
  ): void {
    if (typeof acknowledge !== 'function') return;
    const { user } = socket.data;

    const limit = sendLimit.check(user.id);
    if (!limit.allowed) {
      acknowledge({
        ok: false,
        problem: { kind: 'rateLimited', retryAfterSeconds: limit.retryAfterSeconds },
      });
      return;
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      acknowledge({
        ok: false,
        problem: { kind: 'validation', fieldErrors: fieldErrorsFrom(parsed.error) },
      });
      return;
    }

    try {
      if (findUserBySessionToken(socket.data.token) === undefined) {
        acknowledge({ ok: false, problem: { kind: 'unauthenticated' } });
        socket.disconnect(true);
        return;
      }
      acknowledge({ ok: true, event: work(parsed.data) });
    } catch (error) {
      acknowledge({
        ok: false,
        problem: toProblem(error instanceof Error ? error : String(error), operation),
      });
    }
  }

  function handleSend(
    socket: RealtimeSocket,
    payload: z.core.util.JSONType,
    acknowledge: ((ack: SendAck) => void) | undefined,
  ): void {
    const { user } = socket.data;
    handleRequest(
      'message.send',
      socket,
      sendMessageRequestSchema,
      payload,
      acknowledge,
      (input) => {
        const sent = sendMessage(user, input);
        tabsOf(sent.recipientId).emit(conversationEvents.messageNew, sent.forOther);
        // The author's other tabs get it too. This tab gets it as the acknowledgement as well.
        tabsOf(user.id).except(socket.id).emit(conversationEvents.messageNew, sent.forAuthor);
        // A new conversation has no presence yet on either side.
        tabsOf(user.id).emit(conversationEvents.presenceUpdate, {
          userId: sent.recipientId,
          online: presence.isOnline(sent.recipientId),
        });
        tabsOf(sent.recipientId).emit(conversationEvents.presenceUpdate, {
          userId: user.id,
          online: true,
        });
        return sent.forAuthor;
      },
    );
  }

  function handleRespond(
    socket: RealtimeSocket,
    payload: z.core.util.JSONType,
    acknowledge: ((ack: SendAck) => void) | undefined,
  ): void {
    const { user } = socket.data;
    handleRequest(
      'invite.respond',
      socket,
      inviteResponseRequestSchema,
      payload,
      acknowledge,
      (input) => {
        const answer = respondToInvite(user, input);
        tabsOf(answer.otherId).emit(conversationEvents.inviteUpdated, answer.updated.forOther);
        tabsOf(user.id)
          .except(socket.id)
          .emit(conversationEvents.inviteUpdated, answer.updated.forAuthor);
        if (answer.reply !== undefined) {
          tabsOf(answer.otherId).emit(conversationEvents.messageNew, answer.reply.forOther);
          tabsOf(user.id).emit(conversationEvents.messageNew, answer.reply.forAuthor);
        }
        return answer.updated.forAuthor;
      },
    );
  }

  io.on('connection', (socket) => {
    const { user } = socket.data;
    void socket.join(userRoom(user.id));

    if (presence.connect(user.id)) announce(user.id, true);
    socket.emit(conversationEvents.presenceSnapshot, {
      onlineIds: presence.onlineAmong(listPartnerIds(user.id)),
    });

    socket.on(conversationEvents.send, (payload, acknowledge) =>
      handleSend(socket, payload, acknowledge),
    );
    socket.on(conversationEvents.respondToInvite, (payload, acknowledge) =>
      handleRespond(socket, payload, acknowledge),
    );

    socket.on('disconnect', () => {
      if (presence.disconnect(user.id)) announce(user.id, false);
    });
  });

  return io;
}
