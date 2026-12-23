import type { QueryClient } from '@tanstack/react-query';
import { calendarQueries, clashQueries } from '@/entities/game';
import { openGameQueries } from '@/entities/player';
import {
  conversationApi,
  conversationQueries,
  mergeMessages,
  type Message,
} from '@/entities/conversation';

/** An invite the other player can still change while this tab is offline. */
function canChangeMeanwhile(message: Message, now: Date): boolean {
  const { invite } = message;
  if (invite === undefined) return false;
  if (invite.status === 'pending') return true;
  // A confirmed game can be cancelled until it starts.
  return invite.status === 'accepted' && new Date(invite.startsAt).getTime() > now.getTime();
}

async function catchUpThread(
  queryClient: QueryClient,
  thread: readonly Message[],
  now: Date,
): Promise<void> {
  const [first] = thread;
  const last = thread.at(-1);
  if (first === undefined || last === undefined) return;
  const { conversationId } = first;
  const key = conversationQueries.messages(conversationId).queryKey;

  // An answer or a cancel given while offline changes an older message, so it needs a full reload.
  const hasOpenInvite = thread.some((message) => canChangeMeanwhile(message, now));
  try {
    if (hasOpenInvite) {
      await queryClient.invalidateQueries({ queryKey: key });
      return;
    }
    const missed = await conversationApi.messages(conversationId, last.id);
    queryClient.setQueryData(key, (current) => current && mergeMessages(current, missed));
  } catch {
    await queryClient.invalidateQueries({ queryKey: key });
  }
}

/**
 * After a reconnect, asks for what arrived while the socket was away: the conversation list, and
 * the messages after the last one of every thread that is loaded, the calendar and open games.
 */
export async function catchUp(queryClient: QueryClient, now: Date = new Date()): Promise<void> {
  const threads = queryClient.getQueriesData<readonly Message[]>(conversationQueries.allMessages());
  await Promise.all([
    queryClient.invalidateQueries(conversationQueries.list()),
    queryClient.invalidateQueries(calendarQueries.all()),
    queryClient.invalidateQueries(clashQueries.all()),
    queryClient.invalidateQueries(openGameQueries.all()),
    ...threads.map(([, thread]) => thread && catchUpThread(queryClient, thread, now)),
  ]);
}
