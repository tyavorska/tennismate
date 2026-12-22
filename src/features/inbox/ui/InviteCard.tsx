import Link from 'next/link';
import { useState } from 'react';
import {
  formatInviteDay,
  formatMessageTime,
  type Invite,
  type InviteResponseRequest,
} from '@/entities/conversation';
import type { ApiError } from '@/shared/api';
import { formatTimeRange } from '@/shared/lib';
import { Button, FormAlert } from '@/shared/ui';
import { CancelGameForm } from './CancelGameForm';
import styles from './InviteCard.module.css';

type InviteCardProps = {
  invite: Invite;
  /** When the invite was sent. */
  sentAt: string;
  viewerId: string;
  /** First name of the other player. */
  partnerName: string;
  timeZone: string;
  isResponding: boolean;
  /** Why the last answer to this invite failed. It stays with this card, not the whole chat. */
  error?: ApiError;
  onRespond: (action: InviteResponseRequest['action'], reason?: string) => void;
};

type FooterProps = Pick<
  InviteCardProps,
  'invite' | 'viewerId' | 'partnerName' | 'isResponding' | 'onRespond'
> & {
  isProposer: boolean;
};

function Confirmed({
  invite,
  partnerName,
  isResponding,
  onRespond,
}: Omit<FooterProps, 'viewerId' | 'isProposer'>) {
  const [isCancelling, setIsCancelling] = useState(false);
  const [wasKept, setWasKept] = useState(false);
  // Read once when the card appears; the server refuses a cancel after the start either way.
  const [shownAt] = useState(() => Date.now());
  const hasStarted = new Date(invite.startsAt).getTime() <= shownAt;

  return (
    <>
      <div className={styles.actions}>
        <p className={styles.confirmed}>
          <span aria-hidden="true">✓ </span>
          Confirmed by both ·{' '}
          <Link href={`/calendar?day=${invite.date}`} className={styles.calendarLink}>
            in your calendar
          </Link>
        </p>
        {!hasStarted && !isCancelling && (
          <Button
            variant="outline"
            // Back from "Keep game", focus returns to the button that opened the form.
            autoFocus={wasKept}
            isDisabled={isResponding}
            onPress={() => setIsCancelling(true)}
          >
            Cancel game
          </Button>
        )}
      </div>
      {!hasStarted && isCancelling && (
        <CancelGameForm
          partnerName={partnerName}
          isResponding={isResponding}
          onCancel={(reason) => onRespond('cancelGame', reason)}
          onKeep={() => {
            setIsCancelling(false);
            setWasKept(true);
          }}
        />
      )}
    </>
  );
}

function cancelledText(invite: Invite, viewerId: string, partnerName: string): string {
  if (invite.cancelledBy === undefined) return 'Game cancelled';
  return `Game cancelled by ${invite.cancelledBy === viewerId ? 'you' : partnerName}`;
}

function Footer({
  invite,
  viewerId,
  isProposer,
  partnerName,
  isResponding,
  onRespond,
}: FooterProps) {
  if (invite.status === 'accepted') {
    return (
      <Confirmed
        invite={invite}
        partnerName={partnerName}
        isResponding={isResponding}
        onRespond={onRespond}
      />
    );
  }
  if (invite.gameCancelledAt !== undefined) {
    return <p className={styles.closed}>{cancelledText(invite, viewerId, partnerName)}</p>;
  }
  if (invite.status === 'pending' && isProposer) {
    return (
      <div className={styles.actions}>
        <p className={styles.waiting}>Waiting for {partnerName}</p>
        <Button variant="outline" isDisabled={isResponding} onPress={() => onRespond('cancel')}>
          Cancel invite
        </Button>
      </div>
    );
  }
  if (invite.status === 'pending') {
    return (
      <div className={styles.actions}>
        <Button variant="solid" isDisabled={isResponding} onPress={() => onRespond('accept')}>
          Accept
        </Button>
        <Button variant="outline" isDisabled={isResponding} onPress={() => onRespond('decline')}>
          Decline
        </Button>
      </div>
    );
  }
  const closed = { declined: 'Declined', cancelled: 'Cancelled', expired: 'Expired' } as const;
  return <p className={styles.closed}>{closed[invite.status]}</p>;
}

/** A "let's play" invite in the thread: the day, the court, and what can be done with it now. */
export function InviteCard({
  invite,
  sentAt,
  viewerId,
  partnerName,
  timeZone,
  isResponding,
  error,
  onRespond,
}: InviteCardProps) {
  const isProposer = invite.proposerId === viewerId;

  return (
    <li className={isProposer ? styles.mine : styles.theirs}>
      <article className={styles.card} aria-label="Let's play invite">
        <header className={styles.top}>
          <span>Let&apos;s play</span>
          <time dateTime={sentAt}>{formatMessageTime(sentAt, timeZone)}</time>
        </header>
        <div className={styles.body}>
          <p className={styles.when}>
            {formatInviteDay(invite.date)} · {formatTimeRange(invite.time, invite.endsAt, timeZone)}
          </p>
          <p className={styles.court}>{invite.court}</p>
        </div>
        <div className={styles.footer}>
          <Footer
            invite={invite}
            viewerId={viewerId}
            isProposer={isProposer}
            partnerName={partnerName}
            isResponding={isResponding}
            onRespond={onRespond}
          />
          {error !== undefined && (
            <div className={styles.error}>
              <FormAlert referenceId={error.requestId}>{error.message}</FormAlert>
            </div>
          )}
        </div>
      </article>
    </li>
  );
}
