// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createPlayer } from '../testing/players';
import { createSessionToken } from '../testing/sessions';
import { changePassword } from './changePassword';
import { findUserBySessionToken } from './sessionToken';
import { authenticate } from './signIn';

describe('changePassword', () => {
  it('lets the player sign in with the new password and not the old one', async () => {
    const user = await createPlayer('change@example.com');

    expect(
      await changePassword(
        user,
        { currentPassword: 'serve-and-volley', newPassword: 'drop-shot-1' },
        undefined,
      ),
    ).toBe(true);

    expect(await authenticate({ email: user.email, password: 'drop-shot-1' })).toEqual(user);
    expect(await authenticate({ email: user.email, password: 'serve-and-volley' })).toBeUndefined();
  });

  it('keeps the current session and ends every other one', async () => {
    const user = await createPlayer('sessions@example.com');
    const current = createSessionToken(user);
    const otherDevice = createSessionToken(user);

    await changePassword(
      user,
      { currentPassword: 'serve-and-volley', newPassword: 'drop-shot-1' },
      current,
    );

    expect(findUserBySessionToken(current)).toEqual(user);
    expect(findUserBySessionToken(otherDevice)).toBeUndefined();
  });

  it('changes nothing for a wrong current password', async () => {
    const user = await createPlayer('wrong@example.com');
    const otherDevice = createSessionToken(user);

    expect(
      await changePassword(
        user,
        { currentPassword: 'wrong-password', newPassword: 'drop-shot-1' },
        undefined,
      ),
    ).toBe(false);

    expect(await authenticate({ email: user.email, password: 'serve-and-volley' })).toEqual(user);
    expect(findUserBySessionToken(otherDevice)).toEqual(user);
  });

  it('leaves other players signed in', async () => {
    const user = await createPlayer('mine@example.com');
    const other = await createPlayer('theirs@example.com');
    const otherToken = createSessionToken(other);

    await changePassword(
      user,
      { currentPassword: 'serve-and-volley', newPassword: 'drop-shot-1' },
      undefined,
    );

    expect(findUserBySessionToken(otherToken)).toEqual(other);
  });
});
