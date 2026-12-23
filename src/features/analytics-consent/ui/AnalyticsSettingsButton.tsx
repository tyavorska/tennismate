'use client';

import { useSyncExternalStore } from 'react';
import {
  isAnalyticsConfigured,
  onAnalyticsConsentChange,
  readAnalyticsConsent,
  saveAnalyticsConsent,
} from '@/shared/lib';
import { Button } from '@/shared/ui';

const isAllowed = (): boolean => isAnalyticsConfigured && readAnalyticsConsent() === 'granted';

/** Lets a visitor who accepted analytics take it back. */
export function AnalyticsSettingsButton() {
  const canWithdraw = useSyncExternalStore(onAnalyticsConsentChange, isAllowed, () => false);
  if (!canWithdraw) return null;
  return (
    <Button variant="outlineOnDark" onPress={() => saveAnalyticsConsent('denied')}>
      Turn off analytics cookies
    </Button>
  );
}
