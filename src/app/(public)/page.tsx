import { headers } from 'next/headers';
import { heroAssignmentHeader, parseHeroAssignment } from '@/entities/landing-hero';
import { HomePage } from '@/views/home';

export default async function Page() {
  const assignment = parseHeroAssignment((await headers()).get(heroAssignmentHeader));
  return <HomePage assignment={assignment} />;
}
