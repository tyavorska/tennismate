// Prints the numbers to agree on before an experiment starts: `npm run experiment:plan`.
import { sampleSizePerArm, simulatePeeking, srmThreshold } from './stats';

const percent = (share: number, digits = 0): string => `${(share * 100).toFixed(digits)}%`;

const lifts = [0.1, 0.2, 0.3] as const;
const sizes = [0.02, 0.05, 0.1].map((baseline) => ({
  'sign-up rate today': percent(baseline),
  ...Object.fromEntries(
    lifts.map((relativeLift) => [
      `to find +${percent(relativeLift)}`,
      sampleSizePerArm({ baseline, relativeLift }).toLocaleString('en'),
    ]),
  ),
}));
console.log('Visitors needed on each side (two-sided, alpha 5%, power 80%):');
console.table(sizes);

const days = 14;
const experiments = 4000;
const peeking = simulatePeeking({
  days,
  visitorsPerArmPerDay: 400,
  signUpRate: 0.05,
  experiments,
});
console.log(
  `\nSimulated: ${experiments.toLocaleString('en')} experiments where both sides are identical.`,
);
console.log(`Read once after ${days} days: ${percent(peeking.checkedOnce, 1)} false wins.`);
console.log(`Checked daily, stopped at p < 0.05: ${percent(peeking.checkedDaily, 1)} false wins.`);
console.log(`\nSRM: if srmPValue(control, treatment) < ${srmThreshold}, do not read the results.`);
