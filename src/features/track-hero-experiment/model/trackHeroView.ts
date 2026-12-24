import type { HeroAssignment } from '@/entities/landing-hero';
import { muteAnalytics, setSharedEventParams, trackEvent } from '@/shared/lib';

let trackedExperimentId: string | undefined;

/** Sends one exposure per page load, and puts the variant on the sign-up event that may follow. */
export function trackHeroView(assignment: HeroAssignment): void {
  if (assignment.status === 'preview') muteAnalytics();
  if (assignment.status !== 'enrolled' || trackedExperimentId === assignment.experimentId) return;

  trackedExperimentId = assignment.experimentId;
  // The event and parameter names are the ones GrowthBook reads from GA4.
  const params = { experiment_id: assignment.experimentId, variation_id: assignment.variationId };
  setSharedEventParams(params);
  trackEvent('experiment_viewed', params);
}
