import type { Metadata } from 'next';
import { connection } from 'next/server';
import { listCities } from '@/server/cities';
import { SignUpPage } from '@/views/sign-up';

export const metadata: Metadata = { title: 'Sign up | Let.' };

export default async function Page() {
  // Cities are imported after the build, so a prerendered page would keep an outdated list.
  await connection();

  return <SignUpPage cities={listCities()} />;
}
