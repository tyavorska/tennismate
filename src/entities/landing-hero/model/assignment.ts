import { z } from 'zod';
import { heroVariantSchema } from './variant';

/**
 * Which hero a request gets, and why:
 * - `off`: no experiment is running for this visitor, so nothing is tracked.
 * - `enrolled`: the visitor is in the experiment and a view counts as an exposure.
 * - `preview`: the variant was forced in the URL, so the visit is left out of the results.
 */
export const heroAssignmentSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('off'), variant: heroVariantSchema }),
  z.object({ status: z.literal('preview'), variant: heroVariantSchema }),
  z.object({
    status: z.literal('enrolled'),
    variant: heroVariantSchema,
    experimentId: z.string().min(1),
    variationId: z.string().min(1),
  }),
]);
export type HeroAssignment = z.infer<typeof heroAssignmentSchema>;

export const noHeroExperiment: HeroAssignment = { status: 'off', variant: 'control' };

/** Set by the proxy on the request it passes to the page. Never sent to the browser. */
export const heroAssignmentHeader = 'x-let-hero-assignment';

export function serializeHeroAssignment(assignment: HeroAssignment): string {
  return encodeURIComponent(JSON.stringify(assignment));
}

function parseJson(text: string): z.core.util.JSONType | undefined {
  try {
    return JSON.parse(decodeURIComponent(text));
  } catch {
    return undefined;
  }
}

/** Anything missing or malformed means "no experiment", so the page always has a hero to show. */
export function parseHeroAssignment(value: string | null): HeroAssignment {
  if (value === null) return noHeroExperiment;
  const parsed = heroAssignmentSchema.safeParse(parseJson(value));
  return parsed.success ? parsed.data : noHeroExperiment;
}
