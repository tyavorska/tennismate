import { ntrpRatingSchema, type NewGame } from '@/entities/player';
import { gameDurationSchema } from '@/shared/config';
import type { OfferGameInput } from './offerGameSchema';

/** Turns the form into what the server expects, or undefined when a select holds an unknown value. */
export function newGameFromOffer(offer: OfferGameInput): NewGame | undefined {
  const rating = ntrpRatingSchema.safeParse(Number(offer.rating));
  const durationMinutes = gameDurationSchema.safeParse(Number(offer.durationMinutes));
  if (!rating.success || !durationMinutes.success) return undefined;
  return { ...offer, rating: rating.data, durationMinutes: durationMinutes.data };
}
