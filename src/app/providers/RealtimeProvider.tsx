'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { publicEnv } from '@/shared/config';
import { SocketContext } from '@/shared/hooks';

/** One socket per tab, open while the signed-in app is on screen. Cookies authenticate it. */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [socket] = useState(() =>
    io(publicEnv.NEXT_PUBLIC_REALTIME_URL, { autoConnect: false, withCredentials: true }),
  );

  useEffect(() => {
    // Only a refused session ends here. A network failure is retried by the socket itself.
    function onConnectError(error: Error): void {
      if (error.message !== 'unauthenticated') return;
      // As on signing out: the next player on this device must not see this one's data.
      queryClient.clear();
      const here = `${window.location.pathname}${window.location.search}`;
      router.replace(`/sign-in?returnTo=${encodeURIComponent(here)}`);
    }

    // The server closes a socket whose session has ended, and the client does not retry that by
    // itself. Connecting again gets the refusal above, or a fresh connection if the player signed in.
    function onDisconnect(reason: string): void {
      if (reason === 'io server disconnect') socket.connect();
    }

    socket.on('connect_error', onConnectError);
    socket.on('disconnect', onDisconnect);
    socket.connect();
    return () => {
      socket.off('connect_error', onConnectError);
      socket.off('disconnect', onDisconnect);
      socket.disconnect();
    };
  }, [socket, router, queryClient]);

  return <SocketContext value={socket}>{children}</SocketContext>;
}
