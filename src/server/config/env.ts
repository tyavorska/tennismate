import 'server-only';
import { z } from 'zod';

const serverEnvSchema = z.object({
  DATABASE_PATH: z.string().min(1).default('data/tennismate.db'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REALTIME_PORT: z.coerce.number().int().positive().default(4000),
  /** The web app's origin. The realtime server accepts browser connections only from it. */
  REALTIME_ALLOWED_ORIGIN: z.url().default('http://localhost:3000'),
  /** Off until the privacy policy covers the visitor cookie. While off, no cookie is set. */
  EXPERIMENTS_ENABLED: z.stringbool().default(false),
  /** Opens `/lab/*`, the client-side versions used to measure flicker. Keep it off in production. */
  EXPERIMENT_LAB: z.stringbool().default(false),
  /** GrowthBook SDK connection. Without it the flags come from `server/experiments/localPayload.ts`. */
  GROWTHBOOK_CLIENT_KEY: z.string().min(1).optional(),
  GROWTHBOOK_API_HOST: z.url().default('https://cdn.growthbook.io'),
  /** Sanity project for the landing copy. Without it the copy comes from the code. */
  SANITY_PROJECT_ID: z.string().min(1).optional(),
  SANITY_DATASET: z.string().min(1).default('production'),
});

// An empty value in an env file means "not set", so the default applies.
const setValues = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== ''),
);

export const serverEnv = serverEnvSchema.parse(setValues);
