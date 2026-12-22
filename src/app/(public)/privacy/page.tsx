import type { Metadata } from 'next';
import { PrivacyPage } from '@/views/legal';

export const metadata: Metadata = { title: 'Privacy policy | Let.' };

export default function Page() {
  return <PrivacyPage />;
}
