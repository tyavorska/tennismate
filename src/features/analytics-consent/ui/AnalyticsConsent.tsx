'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { routes } from '@/shared/config';
import {
  isAnalyticsConfigured,
  onAnalyticsConsentChange,
  readAnalyticsConsent,
  resumeAnalytics,
  saveAnalyticsConsent,
} from '@/shared/lib';
import { Button, Notice } from '@/shared/ui';

const isDecisionNeeded = (): boolean =>
  isAnalyticsConfigured && readAnalyticsConsent() === undefined;

/** Asks before any analytics loads. Accept and decline look the same on purpose. */
export function AnalyticsConsent() {
  const isOpen = useSyncExternalStore(
    onAnalyticsConsentChange,
    isDecisionNeeded,
    () => isAnalyticsConfigured,
  );

  useLayoutEffect(() => {
    // Dev Strict Mode remounts can clear the attribute the head script set.
    if (isDecisionNeeded()) document.documentElement.dataset.notice = '';
    resumeAnalytics();
  }, []);

  if (!isOpen) return null;
  return (
    <Notice
      label="Analytics cookies"
      actions={
        <>
          <Button variant="secondary" onPress={() => saveAnalyticsConsent('denied')}>
            Decline
          </Button>
          <Button variant="secondary" onPress={() => saveAnalyticsConsent('granted')}>
            Accept
          </Button>
        </>
      }
    >
      May we use Google Analytics cookies to see which version of this page works better? Let. works
      the same if you decline. <Link href={routes.privacy}>Privacy policy</Link>
    </Notice>
  );
}
