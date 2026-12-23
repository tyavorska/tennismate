import 'server-only';
import { z } from 'zod';

/** A random id used only to keep a visitor on one variant. Never linked to an account or sent on. */
export const visitorCookieName = 'visitor';
export const visitorCookieMaxAgeSeconds = 60 * 60 * 24 * 90;

const visitorIdSchema = z.uuid();

export function readVisitorId(cookie: string | undefined): string | undefined {
  const parsed = visitorIdSchema.safeParse(cookie);
  return parsed.success ? parsed.data : undefined;
}
