'use client';

import { useEffect } from 'react';
import type { HeroAssignment } from '@/entities/landing-hero';
import { trackHeroView } from '../model/trackHeroView';

type HeroExposureProps = {
  assignment: HeroAssignment;
};

/**
 * Counts the view in the browser, not in the proxy: the proxy also sees prefetches and bots, and
 * counting those would put people in the experiment who never saw the page.
 */
export function HeroExposure({ assignment }: HeroExposureProps) {
  useEffect(() => trackHeroView(assignment), [assignment]);
  return null;
}
