'use client';

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { GrowthBook } from '@growthbook/growthbook';
import { heroFeatureKey, heroVariantSchema, type HeroVariant } from '@/entities/landing-hero';
import { hideTimeoutMs, variantAppliedMark } from '../model/heroLab';

type ClientSideHeroProps = {
  /** Both heroes, already rendered on the server. */
  versions: Readonly<Record<HeroVariant, ReactNode>>;
};

/** Shows the original, then asks for the flags and switches, as a client-side test does. */
export function ClientSideHero({ versions }: ClientSideHeroProps) {
  const [variant, setVariant] = useState<HeroVariant>('control');
  const [isDecided, setIsDecided] = useState(false);

  useEffect(() => {
    const growthbook = new GrowthBook({
      apiHost: window.location.origin,
      clientKey: 'lab',
      attributes: { id: crypto.randomUUID() },
    });
    void growthbook.init({ timeout: hideTimeoutMs }).then(() => {
      const value = heroVariantSchema.safeParse(
        growthbook.getFeatureValue(heroFeatureKey, 'control'),
      );
      if (value.success) setVariant(value.data);
      setIsDecided(true);
    });
    return () => growthbook.destroy();
  }, []);

  // Before the paint, so the mark is the moment the DOM changed and the page is not hidden longer.
  useLayoutEffect(() => {
    if (!isDecided) return;
    performance.mark(variantAppliedMark);
    document.documentElement.style.opacity = '';
  }, [isDecided]);

  return versions[variant];
}
