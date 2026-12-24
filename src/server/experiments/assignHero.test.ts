// @vitest-environment node
import { GrowthBookClient } from '@growthbook/growthbook';
import { describe, expect, it } from 'vitest';
import { heroFeatureKey, noHeroExperiment } from '@/entities/landing-hero';
import { assignHero, labPayload } from './index';

const visitorId = '6f1b1c1e-6a52-4a53-9d2b-0d7a3f3c1a11';

describe('assignHero', () => {
  it('gives the same visitor the same variant every time', () => {
    const first = assignHero(visitorId);

    expect(first.status).toBe('enrolled');
    expect(Array.from({ length: 20 }, () => assignHero(visitorId))).toEqual(
      Array.from({ length: 20 }, () => first),
    );
  });

  it('splits visitors about evenly', () => {
    const visitors = 10_000;
    const treated = Array.from({ length: visitors }, (_, index) =>
      assignHero(`visitor-${index}`),
    ).filter(({ variant }) => variant === 'treatment').length;

    // Four standard deviations of a fair split: 4 × √(10,000 × 0.5 × 0.5) = 200.
    expect(Math.abs(treated - visitors / 2)).toBeLessThan(200);
  });

  it('reports the ids analytics needs', () => {
    const client = new GrowthBookClient().initSync({ payload: labPayload });

    expect(assignHero(visitorId, client)).toEqual({
      status: 'enrolled',
      variant: 'treatment',
      experimentId: 'landing-hero-outcome',
      variationId: 'treatment',
    });
  });

  it('shows the control and enrols nobody while the flags are missing', () => {
    expect(assignHero(visitorId, new GrowthBookClient())).toEqual(noHeroExperiment);
  });

  it('enrols nobody once the winner is rolled out to everyone', () => {
    const client = new GrowthBookClient().initSync({
      payload: { features: { [heroFeatureKey]: { defaultValue: 'treatment' } } },
    });

    expect(assignHero(visitorId, client)).toEqual({ status: 'off', variant: 'treatment' });
  });

  it('shows the control when the flag holds a value the page does not know', () => {
    const client = new GrowthBookClient().initSync({
      payload: { features: { [heroFeatureKey]: { defaultValue: 'blue' } } },
    });

    expect(assignHero(visitorId, client)).toEqual(noHeroExperiment);
  });
});
