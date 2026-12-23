import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_REALTIME_URL: z.url().default('http://localhost:4000'),
  /** Sentry project address. Public by design. Leave it out and error reporting stays off. */
  NEXT_PUBLIC_SENTRY_DSN: z.url().optional(),
  /** GA4 measurement id. Leave it out and there is no analytics and no consent banner. */
  NEXT_PUBLIC_GA_ID: z
    .string()
    .regex(/^G-[A-Z0-9]+$/)
    .optional(),
});

// Next inlines `process.env.NEXT_PUBLIC_*` only when it is written out in full.
export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_REALTIME_URL: process.env.NEXT_PUBLIC_REALTIME_URL,
  // An empty value (an unset CI variable) means "off", not an invalid URL.
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID || undefined,
});
