'use client';

import { useQuery } from '@tanstack/react-query';
import { formatInviteDay } from '@/entities/conversation';
import { clashQueries, type Clash, type ClashCheck } from '@/entities/game';
import { toApiError } from '@/shared/api';
import { formatTimeRange, toWallClock } from '@/shared/lib';
import { FormAlert } from '@/shared/ui';
import styles from './ClashWarning.module.css';

type ClashWarningProps = {
  check: ClashCheck;
  timeZone: string;
};

function describeClash(clash: Clash, timeZone: string): string {
  const start = toWallClock(new Date(clash.startsAt), timeZone);
  const range = formatTimeRange(start.time, clash.endsAt, timeZone);
  return `You already have a game then: ${formatInviteDay(start.date)} · ${range} at ${clash.court}. You can still send.`;
}

/** Tells the proposer about one of their own games at the chosen time. They may still send. */
export function ClashWarning({ check, timeZone }: ClashWarningProps) {
  const result = useQuery(clashQueries.check(check));

  if (result.error !== null) {
    const error = toApiError(result.error);
    return <FormAlert referenceId={error.requestId}>{error.message}</FormAlert>;
  }
  const clash = result.data?.clash ?? null;
  return (
    <p className={clash === null ? undefined : styles.clash} role="status">
      {clash === null ? '' : describeClash(clash, timeZone)}
    </p>
  );
}
