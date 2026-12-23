import type { ReactNode } from 'react';
import { AnalyticsConsent } from '@/features/analytics-consent';
import { Header } from '@/widgets/header';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      {children}
      <AnalyticsConsent />
    </>
  );
}
