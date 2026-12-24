/** Below this p-value the split itself is broken, so the results are not read at all. */
export const srmThreshold = 0.001;

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error below 1.5e-7). */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const series =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const tail = (series * Math.exp(-x * x)) / 2;
  return z < 0 ? tail : 1 - tail;
}

/** The z-score with this much probability below it, found by bisection. */
function normalQuantile(probability: number): number {
  let low = -10;
  let high = 10;
  while (high - low > 1e-9) {
    const middle = (low + high) / 2;
    if (normalCdf(middle) < probability) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

const twoSidedP = (z: number): number => 2 * normalCdf(-Math.abs(z));

/**
 * Sample ratio mismatch: the chance of a split this uneven when the test really is 50/50.
 * A chi-square test with one degree of freedom.
 */
export function srmPValue(control: number, treatment: number): number {
  const expected = (control + treatment) / 2;
  const chiSquare = ((control - expected) ** 2 + (treatment - expected) ** 2) / expected;
  return twoSidedP(Math.sqrt(chiSquare));
}

type SampleSizeInput = Readonly<{
  /** Share of visitors who sign up today, such as 0.05. */
  baseline: number;
  /** Smallest relative lift worth finding, such as 0.2 for 5% → 6%. */
  relativeLift: number;
  alpha?: number;
  power?: number;
}>;

/** Visitors needed on each side for a two-sided test of two proportions. */
export function sampleSizePerArm({
  baseline,
  relativeLift,
  alpha = 0.05,
  power = 0.8,
}: SampleSizeInput): number {
  const lifted = baseline * (1 + relativeLift);
  const mean = (baseline + lifted) / 2;
  const spread =
    normalQuantile(1 - alpha / 2) * Math.sqrt(2 * mean * (1 - mean)) +
    normalQuantile(power) * Math.sqrt(baseline * (1 - baseline) + lifted * (1 - lifted));
  return Math.ceil((spread / (lifted - baseline)) ** 2);
}

/** Two-sided p-value for a difference in sign-up rate, with the same visitors on each side. */
function proportionPValue(first: number, second: number, visitorsPerArm: number): number {
  const pooled = (first + second) / (2 * visitorsPerArm);
  if (pooled === 0 || pooled === 1) return 1;
  const standardError = Math.sqrt((2 * pooled * (1 - pooled)) / visitorsPerArm);
  return twoSidedP((first - second) / visitorsPerArm / standardError);
}

/** A seeded random generator (mulberry32), so a simulation gives the same answer every time. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type PeekingInput = Readonly<{
  days: number;
  visitorsPerArmPerDay: number;
  signUpRate: number;
  experiments: number;
  seed?: number;
}>;

type PeekingResult = Readonly<{
  /** Share of experiments called a win when someone checks daily and stops at p < 0.05. */
  checkedDaily: number;
  /** The same share when the result is read once, at the end. */
  checkedOnce: number;
}>;

/** Runs experiments where both sides are identical, so every "win" is a false one. */
export function simulatePeeking({
  days,
  visitorsPerArmPerDay,
  signUpRate,
  experiments,
  seed = 1,
}: PeekingInput): PeekingResult {
  const random = createRandom(seed);
  const signUpsInOneDay = (): number => {
    let count = 0;
    for (let visitor = 0; visitor < visitorsPerArmPerDay; visitor += 1) {
      if (random() < signUpRate) count += 1;
    }
    return count;
  };

  let stoppedEarly = 0;
  let wrongAtTheEnd = 0;
  for (let experiment = 0; experiment < experiments; experiment += 1) {
    let first = 0;
    let second = 0;
    let everSignificant = false;
    let isSignificant = false;
    for (let day = 1; day <= days; day += 1) {
      first += signUpsInOneDay();
      second += signUpsInOneDay();
      isSignificant = proportionPValue(first, second, day * visitorsPerArmPerDay) < 0.05;
      everSignificant ||= isSignificant;
    }
    if (everSignificant) stoppedEarly += 1;
    if (isSignificant) wrongAtTheEnd += 1;
  }
  return { checkedDaily: stoppedEarly / experiments, checkedOnce: wrongAtTheEnd / experiments };
}
