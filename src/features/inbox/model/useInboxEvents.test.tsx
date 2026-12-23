import { describe, expect, it, vi } from 'vitest';
import { conversationQueries } from '@/entities/conversation';
import { calendarQueries, clashQueries } from '@/entities/game';
import { openGameQueries } from '@/entities/player';
import {
  createTestQueryClient,
  createTestSocket,
  renderWithQuery,
  TestRealtime,
} from '@/shared/testing';
import { useInboxEvents } from './useInboxEvents';

function Listener() {
  useInboxEvents();
  return null;
}

describe('useInboxEvents', () => {
  it('loads games, the calendar and the open chats again when a game changed elsewhere', () => {
    const socket = createTestSocket();
    const client = createTestQueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    renderWithQuery(
      <TestRealtime socket={socket}>
        <Listener />
      </TestRealtime>,
      client,
    );

    socket.listeners('games:changed').forEach((listener) => listener());

    expect(invalidate.mock.calls.map(([filters]) => filters)).toEqual([
      calendarQueries.all(),
      clashQueries.all(),
      openGameQueries.all(),
      conversationQueries.allMessages(),
    ]);
  });
});
