import { z } from 'zod';
import type { HeroVariant } from './variant';

export const heroCopySchema = z.object({
  eyebrow: z.string().min(1),
  headline: z.string().min(1),
  /** The second part of the headline, in the accent colour. */
  accent: z.string().min(1),
  lead: z.string().min(1),
  points: z.array(z.string().min(1)).readonly(),
});
export type HeroCopy = z.infer<typeof heroCopySchema>;

/** Shown when no CMS is configured, or when it cannot be reached. */
export const defaultHeroCopy = {
  control: {
    eyebrow: 'Tennis community · Free to join',
    headline: "Let's",
    accent: 'play.',
    lead: 'Find a hitting partner at your level, offer a game or join one, and agree the court and time in chat. On the web today, with iPhone and Android apps on the way.',
    points: [],
  },
  treatment: {
    eyebrow: 'Tennis community · Free to join',
    headline: 'Find a partner',
    accent: 'at your level.',
    lead: 'Message a player in your city or join an open game, then agree the court and time in chat.',
    points: [
      'Filter players by level and district',
      'See the open games in your city, day by day',
      'Free, with nothing to install',
    ],
  },
} as const satisfies Record<HeroVariant, HeroCopy>;
