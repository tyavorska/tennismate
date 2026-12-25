'use client';

import type { ReactNode } from 'react';
import type { ChatPartner, Plan } from '@/entities/conversation';
import { Button } from '@/shared/ui';
import { useInboxControls } from './InboxProvider';
import styles from './InboxLinks.module.css';

type OpenInboxButtonProps = {
  className?: string;
};

/** Link-style button that opens the full inbox. */
export function OpenInboxButton({ className }: OpenInboxButtonProps) {
  const { open } = useInboxControls();

  return (
    <Button
      variant="ghost"
      className={[styles.link, className].filter(Boolean).join(' ')}
      onPress={() => open()}
    >
      Open all
    </Button>
  );
}

type PlayerButtonProps = {
  player: ChatPartner;
  className?: string;
};

/** Opens the chat with a player and the invite form, ready to propose a court. */
export function LetsPlayButton({ player, className }: PlayerButtonProps) {
  const { open } = useInboxControls();

  return (
    <Button
      variant="ball"
      className={[styles.compact, className].filter(Boolean).join(' ')}
      aria-label={`Let's play with ${player.name}`}
      onPress={() => open({ player, invite: true })}
    >
      Let&apos;s play
    </Button>
  );
}

type MessageButtonProps = PlayerButtonProps & {
  /** The game to show at the top of the chat, when it is still to be played. */
  plan?: Plan;
};

/** Opens the chat with one player, such as someone in the same game. */
export function MessageButton({ player, plan, className }: MessageButtonProps) {
  const { open } = useInboxControls();

  return (
    <Button
      variant="outline"
      className={[styles.compact, className].filter(Boolean).join(' ')}
      aria-label={`Message ${player.name}`}
      onPress={() => open({ player, plan })}
    >
      Message
    </Button>
  );
}

type OpenChatButtonProps = {
  partner: ChatPartner;
  className?: string;
  children: ReactNode;
};

/** Wraps a row, such as an inbox item, so that pressing it opens the chat with that player. */
export function OpenChatButton({ partner, className, children }: OpenChatButtonProps) {
  const { open } = useInboxControls();

  return (
    <Button
      variant="ghost"
      className={[styles.chat, className].filter(Boolean).join(' ')}
      onPress={() => open({ player: partner })}
    >
      {children}
    </Button>
  );
}
