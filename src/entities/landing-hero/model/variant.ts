import { z } from 'zod';

export const heroVariantSchema = z.enum(['control', 'treatment']);
export type HeroVariant = z.infer<typeof heroVariantSchema>;

/** The flag that decides the landing hero. The key must match the feature key in GrowthBook. */
export const heroFeatureKey = 'landing-hero';

/** `/?hero=treatment` previews a variant. A preview is never counted in the results. */
export const heroPreviewParam = 'hero';
