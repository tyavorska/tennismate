import { z } from 'zod';

/**
 * Two ways a client-side testing tool can apply a variant:
 * - `swap`: show the original, then change it when the flags arrive.
 * - `hide`: keep the page invisible until the flags arrive, or until a timeout.
 */
export const heroLabModeSchema = z.enum(['swap', 'hide']);
export type HeroLabMode = z.infer<typeof heroLabModeSchema>;

export const hideTimeoutMs = 4000;

/** Marks the moment the variant replaced the original, for `scripts/experiments/measure.mjs`. */
export const variantAppliedMark = 'hero-variant-applied';
