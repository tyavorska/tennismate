import { describe, expect, it } from 'vitest';
import { newInviteSchema } from './conversation';
import { inviteResponseRequestSchema } from './events';

const invite = {
  court: 'Kazimierz Clay Club',
  date: '2026-11-25',
  time: '18:00',
  durationMinutes: 90,
};

describe('newInviteSchema', () => {
  it('accepts a real day and time', () => {
    expect(newInviteSchema.safeParse(invite).success).toBe(true);
  });

  it.each([{ date: '2026-02-31' }, { date: '2026-13-01' }, { time: '99:99' }, { time: '24:00' }])(
    'rejects %o, which would roll over to another day',
    (wrong) => {
      expect(newInviteSchema.safeParse({ ...invite, ...wrong }).success).toBe(false);
    },
  );

  it.each([45, 75, 180])('rejects a game of %i minutes', (durationMinutes) => {
    expect(newInviteSchema.safeParse({ ...invite, durationMinutes }).success).toBe(false);
  });
});

describe('inviteResponseRequestSchema', () => {
  const inviteId = '00000000-0000-4000-8000-000000000001';

  it('takes a reason of up to 30 characters for cancelling a game', () => {
    const reason = 'x'.repeat(30);
    expect(
      inviteResponseRequestSchema.safeParse({ inviteId, action: 'cancelGame', reason }).success,
    ).toBe(true);
    expect(
      inviteResponseRequestSchema.safeParse({
        inviteId,
        action: 'cancelGame',
        reason: `${reason}x`,
      }).success,
    ).toBe(false);
  });
});
