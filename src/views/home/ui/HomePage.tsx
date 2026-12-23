import { redirect } from 'next/navigation';
import type { HeroAssignment } from '@/entities/landing-hero';
import { HeroExposure } from '@/features/track-hero-experiment';
import { getCurrentUser } from '@/server/auth';
import { listCities } from '@/server/cities';
import { getHeroCopy } from '@/server/landing-content';
import { routes } from '@/shared/config';
import { HeroCopy, LandingSections } from '@/widgets/landing-sections';

type HomePageProps = {
  assignment: HeroAssignment;
};

export async function HomePage({ assignment }: HomePageProps) {
  // Signed-in players start on their dashboard.
  if ((await getCurrentUser()) !== undefined) redirect(routes.players);

  return (
    <>
      <LandingSections
        heroCopy={<HeroCopy copy={await getHeroCopy(assignment.variant)} />}
        cities={listCities()}
      />
      <HeroExposure assignment={assignment} />
    </>
  );
}
