import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conversationQueries,
  messageSchema,
  type Invite,
  type Message,
} from '@/entities/conversation';
import { createTestQueryClient } from '@/shared/testing';
import { catchUp } from './catchUp';

const conversationId = '00000000-0000-4000-8000-0000000000c1';
const now = new Date('2026-11-10T12:00:00.000Z');

function inviteMessage(status: Invite['status'], startsAt: string): Message {
  return messageSchema.parse({
    id: '00000000-0000-4000-8000-0000000000e1',
    conversationId,
    senderId: '00000000-0000-4000-8000-00000000000a',
    clientMessageId: '00000000-0000-4000-8000-0000000000f1',
    text: "Let's play",
    invite: {
      id: '00000000-0000-4000-8000-000000000001',
      status,
      proposerId: '00000000-0000-4000-8000-00000000000a',
      court: 'Park Jordana',
      date: '2026-11-14',
      time: '10:00',
      startsAt,
      durationMinutes: 90,
      endsAt: new Date(new Date(startsAt).getTime() + 90 * 60_000).toISOString(),
    },
    sentAt: '2026-11-04T09:30:00.000Z',
  });
}

async function catchUpWith(message: Message) {
  const fetchMock = vi.fn().mockResolvedValue(Response.json([]));
  vi.stubGlobal('fetch', fetchMock);
  const client = createTestQueryClient();
  const { queryKey } = conversationQueries.messages(conversationId);
  client.setQueryData(queryKey, [message]);
  const invalidate = vi.spyOn(client, 'invalidateQueries');

  await catchUp(client, now);

  const reloaded = invalidate.mock.calls.some(
    ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(queryKey),
  );
  return { reloaded, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe('catchUp', () => {
  it('reloads a thread with a pending invite, which may have been answered meanwhile', async () => {
    const { reloaded } = await catchUpWith(inviteMessage('pending', '2026-11-14T09:00:00.000Z'));

    expect(reloaded).toBe(true);
  });

  it('reloads a thread with a confirmed game ahead, which may have been cancelled meanwhile', async () => {
    const { reloaded } = await catchUpWith(inviteMessage('accepted', '2026-11-14T09:00:00.000Z'));

    expect(reloaded).toBe(true);
  });

  it('only asks for newer messages when the confirmed game has already been played', async () => {
    const { reloaded, fetchMock } = await catchUpWith(
      inviteMessage('accepted', '2026-11-01T09:00:00.000Z'),
    );

    expect(reloaded).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('after='))).toBe(true);
  });
});
