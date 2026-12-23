import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverEnv } from '@/server/config/env';
import { HeroLabPage, heroLabModeSchema } from '@/views/hero-lab';

export const metadata: Metadata = {
  title: 'Hero lab | Let.',
  robots: { index: false, follow: false },
};

export default async function Page({ params }: PageProps<'/lab/[mode]'>) {
  const mode = heroLabModeSchema.safeParse((await params).mode);
  if (!serverEnv.EXPERIMENT_LAB || !mode.success) notFound();
  return <HeroLabPage mode={mode.data} />;
}
