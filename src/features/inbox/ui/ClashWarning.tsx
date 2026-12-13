'use client';

import { useQuery } from '@tanstack/react-query';
import { formatInviteDay } from '@/entities/conversation';
import { clashQueries, type ClashCheck } from '@/entities/game';
import { formatTimeRange, toWallClock } from '@/shared/lib';
import styles from './InboxPanel.module.css';

type ClashWarningProps = {
  check: ClashCheck;
  timeZone: string;
};

/** Tells the proposer about one of their own games at the chosen time. They may still send. */
export function ClashWarning({ check, timeZone }: ClashWarningProps) {
  const result = useQuery(clashQueries.check(check));

  const message = (() => {
    if (result.error !== null) return "We couldn't check your calendar for this time.";
    const clash = result.data?.clash;
    if (clash === undefined || clash === null) return '';
    const start = toWallClock(new Date(clash.startsAt), timeZone);
    return `You already have a game then: ${formatInviteDay(start.date)} · ${formatTimeRange(start.time, clash.endsAt, timeZone)} at ${clash.court}. You can still send.`;
  })();

  return (
    <p className={message === '' ? undefined : styles.clash} role="status">
      {message}
    </p>
  );
}
