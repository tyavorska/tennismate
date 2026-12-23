import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestQueryClient, renderWithQuery } from '@/shared/testing';
import { RealtimeProvider } from './RealtimeProvider';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const socket = vi.hoisted(() => ({
  handlers: new Map<string, (detail: Error | string) => void>(),
  on: vi.fn((event: string, handler: (detail: Error | string) => void) =>
    socket.handlers.set(event, handler),
  ),
  off: vi.fn((event: string) => socket.handlers.delete(event)),
  connect: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('socket.io-client', () => ({ io: () => socket }));

beforeEach(() => {
  socket.handlers.clear();
  router.replace.mockReset();
  socket.connect.mockReset();
  window.history.pushState({}, '', '/players?offer=1');
});

describe('RealtimeProvider', () => {
  it('sends the player to sign in, and back here afterwards, when the session is refused', () => {
    renderWithQuery(<RealtimeProvider>content</RealtimeProvider>);

    socket.handlers.get('connect_error')?.(new Error('unauthenticated'));

    expect(router.replace).toHaveBeenCalledWith('/sign-in?returnTo=%2Fplayers%3Foffer%3D1');
  });

  it("drops the player's cached data when the session is refused", () => {
    const client = createTestQueryClient();
    client.setQueryData(['conversations'], ['private']);
    renderWithQuery(<RealtimeProvider>content</RealtimeProvider>, client);

    socket.handlers.get('connect_error')?.(new Error('unauthenticated'));

    expect(client.getQueryData(['conversations'])).toBeUndefined();
  });

  it('leaves the socket to retry when the connection fails for another reason', () => {
    renderWithQuery(<RealtimeProvider>content</RealtimeProvider>);

    socket.handlers.get('connect_error')?.(new Error('websocket error'));

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('connects again when the server closes it, so an ended session is refused and sent to sign in', () => {
    renderWithQuery(<RealtimeProvider>content</RealtimeProvider>);
    expect(socket.connect).toHaveBeenCalledTimes(1);

    socket.handlers.get('disconnect')?.('io server disconnect');

    expect(socket.connect).toHaveBeenCalledTimes(2);
  });

  it('leaves the socket to reconnect by itself when the network drops', () => {
    renderWithQuery(<RealtimeProvider>content</RealtimeProvider>);

    socket.handlers.get('disconnect')?.('transport close');

    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('closes the connection when the app is left', () => {
    const { unmount } = renderWithQuery(<RealtimeProvider>content</RealtimeProvider>);

    unmount();

    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.handlers.size).toBe(0);
  });
});
