import 'server-only';
import { GrowthBookClient } from '@growthbook/growthbook';
import {
  heroFeatureKey,
  heroVariantSchema,
  noHeroExperiment,
  type HeroAssignment,
} from '@/entities/landing-hero';
import { serverEnv } from '../config/env';
import { localPayload } from './localPayload';

const payloadTimeoutMs = 2000;
const payloadRefreshMs = 60_000;

/**
 * Requests never wait for GrowthBook. Until its payload arrives, and if it never does, the flag has
 * no value: visitors get the control and are not enrolled, so an outage cannot skew the results.
 */
function createClient(): GrowthBookClient {
  const { GROWTHBOOK_CLIENT_KEY: clientKey, GROWTHBOOK_API_HOST: apiHost } = serverEnv;
  if (clientKey === undefined) return new GrowthBookClient().initSync({ payload: localPayload });

  const client = new GrowthBookClient({ apiHost, clientKey });
  void client
    .init({ timeout: payloadTimeoutMs, pollingInterval: payloadRefreshMs })
    .then(({ success, error }) => {
      if (!success) console.error('GrowthBook flags did not load', error?.message ?? 'timeout');
    });
  return client;
}

const growthbook = createClient();

/** Hashes the visitor id with the experiment's seed, so the same visitor always gets one variant. */
export function assignHero(visitorId: string, client = growthbook): HeroAssignment {
  const { value, experiment, experimentResult } = client.evalFeature(heroFeatureKey, {
    attributes: { id: visitorId },
  });
  const variant = heroVariantSchema.safeParse(value);
  if (!variant.success) return noHeroExperiment;
  if (experiment === undefined || experimentResult?.inExperiment !== true) {
    return { status: 'off', variant: variant.data };
  }
  return {
    status: 'enrolled',
    variant: variant.data,
    experimentId: experiment.key,
    variationId: experimentResult.key,
  };
}
