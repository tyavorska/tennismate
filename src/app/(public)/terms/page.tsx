import type { Metadata } from 'next';
import { TermsPage } from '@/views/legal';

export const metadata: Metadata = { title: 'Terms of use | Let.' };

export default function Page() {
  return <TermsPage />;
}
