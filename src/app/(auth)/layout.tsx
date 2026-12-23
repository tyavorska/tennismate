import type { ReactNode } from 'react';
import { AnalyticsConsent } from '@/features/analytics-consent';
import { AuthShell } from '@/widgets/auth-shell';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthShell>
      {children}
      <AnalyticsConsent />
    </AuthShell>
  );
}
