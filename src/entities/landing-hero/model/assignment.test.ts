import { describe, expect, it } from 'vitest';
import {
  noHeroExperiment,
  parseHeroAssignment,
  serializeHeroAssignment,
  type HeroAssignment,
} from '../index';

const enrolled: HeroAssignment = {
  status: 'enrolled',
  variant: 'treatment',
  experimentId: 'landing-hero-outcome',
  variationId: 'treatment',
};

describe('hero assignment header', () => {
  it('reads back what it wrote', () => {
    expect(parseHeroAssignment(serializeHeroAssignment(enrolled))).toEqual(enrolled);
  });

  it.each([
    ['missing', null],
    ['not JSON', 'treatment'],
    ['badly encoded', '%E0%A4%A'],
    ['an unknown variant', encodeURIComponent('{"status":"off","variant":"blue"}')],
    [
      'enrolled without an experiment',
      encodeURIComponent('{"status":"enrolled","variant":"control"}'),
    ],
  ])('shows the control outside the experiment when the header is %s', (_, value) => {
    expect(parseHeroAssignment(value)).toEqual(noHeroExperiment);
  });
});
