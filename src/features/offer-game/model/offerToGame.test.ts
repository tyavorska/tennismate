import { describe, expect, it } from 'vitest';
import type { OfferGameInput } from './offerGameSchema';
import { newGameFromOffer } from './offerToGame';

const offer: OfferGameInput = {
  day: 'Tomorrow',
  time: '18:30',
  durationMinutes: '120',
  format: 'singles',
  rating: '3.5',
  court: 'Park Jordana',
  lookingFor: 'nearLevel',
  note: '',
};

describe('newGameFromOffer', () => {
  it('sends the chosen length in minutes', () => {
    expect(newGameFromOffer(offer)).toMatchObject({ durationMinutes: 120, rating: 3.5 });
  });

  it('sends nothing for a length that is not offered', () => {
    expect(newGameFromOffer({ ...offer, durationMinutes: '75' })).toBeUndefined();
  });
});
