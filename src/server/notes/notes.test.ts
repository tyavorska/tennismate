// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isoDateSchema } from '@/shared/lib';
import { createPlayer } from '../testing/players';
import { listNotes, removeNote, saveNote } from './notes';

const monday = isoDateSchema.parse('2026-11-02');
const tuesday = isoDateSchema.parse('2026-11-03');

describe('notes', () => {
  it('keeps one note per day, and saving again replaces it', async () => {
    const player = await createPlayer('notes-one@example.com');

    saveNote(player, tuesday, 'Ask Ola');
    saveNote(player, monday, 'Restring racket');
    expect(saveNote(player, monday, 'Racket is ready')).toEqual({
      date: monday,
      text: 'Racket is ready',
    });

    expect(listNotes(player)).toEqual([
      { date: monday, text: 'Racket is ready' },
      { date: tuesday, text: 'Ask Ola' },
    ]);
  });

  it('removes a note, and removing it again changes nothing', async () => {
    const player = await createPlayer('notes-remove@example.com');
    saveNote(player, monday, 'Restring racket');
    saveNote(player, tuesday, 'Ask Ola');

    removeNote(player, monday);
    removeNote(player, monday);

    expect(listNotes(player)).toEqual([{ date: tuesday, text: 'Ask Ola' }]);
  });

  it("never shows, replaces or removes another player's note for the same day", async () => {
    const owner = await createPlayer('notes-owner@example.com');
    const stranger = await createPlayer('notes-stranger@example.com');
    saveNote(owner, monday, 'Private');

    expect(listNotes(stranger)).toEqual([]);
    saveNote(stranger, monday, 'Mine');
    removeNote(stranger, monday);

    expect(listNotes(owner)).toEqual([{ date: monday, text: 'Private' }]);
  });
});
