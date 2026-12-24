'use client';

import { usePathname } from 'next/navigation';
import { routes } from '@/shared/config';
import { ButtonLink } from '@/shared/ui';
import styles from './AppShell.module.css';

/** Opens the offer form on the calendar. No other link or button leads to it. */
export function FreeToPlayLink() {
  const isOnCalendar = usePathname() === routes.calendar;

  return (
    <ButtonLink
      href={`${routes.calendar}?offer=1`}
      // On the calendar the form opens over the day being read, so the page stays where it is.
      scroll={!isOnCalendar}
      className={styles.freeToPlay}
    >
      <span>
        I&apos;m free <span className={styles.freeToPlayRest}>to play</span>
      </span>
    </ButtonLink>
  );
}
