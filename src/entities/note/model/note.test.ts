import { describe, expect, it } from 'vitest';
import { maxNoteLength, noteUpdateSchema } from './note';

describe('noteUpdateSchema', () => {
  it('trims the text', () => {
    expect(noteUpdateSchema.parse({ text: '  Ask Ola \n' })).toEqual({ text: 'Ask Ola' });
  });

  it('refuses a blank note, because that is a removal', () => {
    expect(noteUpdateSchema.safeParse({ text: ' \n ' }).success).toBe(false);
  });

  it('allows the longest note and refuses one character more', () => {
    expect(noteUpdateSchema.safeParse({ text: 'a'.repeat(maxNoteLength) }).success).toBe(true);
    expect(noteUpdateSchema.safeParse({ text: 'a'.repeat(maxNoteLength + 1) }).success).toBe(false);
  });
});
