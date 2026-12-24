import 'server-only';
import type { FeatureApiResponse } from '@growthbook/growthbook';
import { heroFeatureKey } from '@/entities/landing-hero';

const heroExperimentKey = 'landing-hero-outcome';

/**
 * The same shape GrowthBook serves, so the experiment runs with no account.
 * Never change the weights or the seed while an experiment is running: visitors would switch sides.
 */
function heroPayload(weights: readonly [number, number]): FeatureApiResponse {
  return {
    features: {
      [heroFeatureKey]: {
        defaultValue: 'control',
        rules: [
          {
            key: heroExperimentKey,
            seed: heroExperimentKey,
            hashAttribute: 'id',
            hashVersion: 2,
            coverage: 1,
            weights: [...weights],
            variations: ['control', 'treatment'],
            meta: [{ key: 'control' }, { key: 'treatment' }],
          },
        ],
      },
    },
  };
}

export const localPayload = heroPayload([0.5, 0.5]);

/** Every visit gets the treatment, so each lab page load has a change to make. */
export const labPayload = heroPayload([0, 1]);
