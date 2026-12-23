import 'server-only';
import { createClient, type SanityClient } from '@sanity/client';
import {
  defaultHeroCopy,
  heroCopySchema,
  type HeroCopy,
  type HeroVariant,
} from '@/entities/landing-hero';
import { serverEnv } from '../config/env';
import { reportError } from '../monitoring';

const revalidateSeconds = 300;
const timeoutMs = 1500;

const heroQuery = `*[_type == "landingHero" && variant == $heroVariant][0]{
  eyebrow, headline, accent, lead, "points": coalesce(points, [])
}`;

function createSanityClient(): SanityClient | undefined {
  const { SANITY_PROJECT_ID: projectId, SANITY_DATASET: dataset } = serverEnv;
  if (projectId === undefined) return undefined;
  return createClient({
    projectId,
    dataset,
    apiVersion: '2026-12-01',
    useCdn: true,
    perspective: 'published',
  });
}

const sanity = createSanityClient();

/** The copy of one hero version. The landing page always renders, with or without the CMS. */
export async function getHeroCopy(
  variant: HeroVariant,
  client: Pick<SanityClient, 'fetch'> | undefined = sanity,
): Promise<HeroCopy> {
  if (client === undefined) return defaultHeroCopy[variant];
  try {
    // Cached, so the CMS adds no time to a normal page load.
    const document = await client.fetch(
      heroQuery,
      { heroVariant: variant },
      {
        next: { revalidate: revalidateSeconds, tags: ['landing-hero'] },
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    return heroCopySchema.parse(document);
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    // The message only: the Sanity error object also holds the whole response.
    console.error('Landing copy did not load, using the copy in the code:', failure.message);
    reportError(failure, 'landing.heroCopy', crypto.randomUUID());
    return defaultHeroCopy[variant];
  }
}
