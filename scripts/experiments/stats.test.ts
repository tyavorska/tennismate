// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sampleSizePerArm, simulatePeeking, srmPValue, srmThreshold } from './stats';

describe('srmPValue', () => {
  it('sees nothing wrong with an even split', () => {
    expect(srmPValue(5000, 5000)).toBeCloseTo(1, 5);
  });

  it('matches the chi-square table: 5,100 against 4,900 is χ² = 4, p = 0.0455', () => {
    expect(srmPValue(5100, 4900)).toBeCloseTo(0.0455, 4);
  });

  it('flags a split that chance does not explain', () => {
    expect(srmPValue(5300, 4700)).toBeLessThan(srmThreshold);
  });
});

describe('sampleSizePerArm', () => {
  it('matches the hand calculation for 5% to 6%', () => {
    expect(sampleSizePerArm({ baseline: 0.05, relativeLift: 0.2 })).toBe(8158);
  });

  it('needs about four times the visitors for half the lift', () => {
    const large = sampleSizePerArm({ baseline: 0.05, relativeLift: 0.2 });
    const small = sampleSizePerArm({ baseline: 0.05, relativeLift: 0.1 });

    expect(small / large).toBeGreaterThan(3.7);
    expect(small / large).toBeLessThan(4);
  });
});

describe('simulatePeeking', () => {
  it('calls far more false wins when the result is checked every day', () => {
    const { checkedDaily, checkedOnce } = simulatePeeking({
      days: 14,
      visitorsPerArmPerDay: 200,
      signUpRate: 0.05,
      experiments: 1000,
    });

    expect(checkedOnce).toBeGreaterThan(0.03);
    expect(checkedOnce).toBeLessThan(0.07);
    expect(checkedDaily).toBeGreaterThan(0.15);
  });
});
