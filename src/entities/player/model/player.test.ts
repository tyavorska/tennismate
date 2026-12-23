import { describe, expect, it } from 'vitest';
import { maxNameLength, profileUpdateSchema } from './player';

function withName(name: string) {
  return profileUpdateSchema.safeParse({ name, neighborhood: 'Kazimierz', rating: 3 });
}

describe('profileUpdateSchema', () => {
  it('allows the longest name and refuses one character more', () => {
    expect(withName('a'.repeat(maxNameLength)).success).toBe(true);
    expect(withName('a'.repeat(maxNameLength + 1)).error?.issues[0]?.message).toBe(
      `Keep the name to ${maxNameLength} characters or fewer.`,
    );
  });
});
