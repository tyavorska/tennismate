import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/shared/testing';
import { ChangePasswordForm } from '../index';

function respondWith(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function fillAndSubmit(current: string, next: string): Promise<void> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Current password'), current);
  await user.type(screen.getByLabelText('New password'), next);
  await user.click(screen.getByRole('button', { name: 'Update password' }));
}

afterEach(() => vi.unstubAllGlobals());

describe('ChangePasswordForm', () => {
  it('sends both passwords and clears the form on success', async () => {
    const fetchMock = respondWith(new Response(null, { status: 204 }));
    renderWithQuery(<ChangePasswordForm />);

    await fillAndSubmit('serve-and-volley', 'drop-shot-1');

    expect(await screen.findByText(/Password updated/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/me/password');
    expect(fetchMock.mock.calls[0]?.[1].method).toBe('PUT');
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      currentPassword: 'serve-and-volley',
      newPassword: 'drop-shot-1',
    });
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });

  it('shows a wrong current password on the field and keeps the input', async () => {
    respondWith(
      Response.json(
        { kind: 'validation', fieldErrors: { currentPassword: 'Password is incorrect.' } },
        { status: 422 },
      ),
    );
    renderWithQuery(<ChangePasswordForm />);

    await fillAndSubmit('wrong-password', 'drop-shot-1');

    expect(await screen.findByText('Password is incorrect.')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveValue('drop-shot-1');
  });

  it('shows a failure and keeps the input when the server is down', async () => {
    respondWith(Response.json({ kind: 'server', requestId: 'abc' }, { status: 500 }));
    renderWithQuery(<ChangePasswordForm />);

    await fillAndSubmit('serve-and-volley', 'drop-shot-1');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveValue('serve-and-volley');
  });

  it('refuses a new password equal to the current one without sending', async () => {
    const fetchMock = respondWith(new Response(null, { status: 204 }));
    renderWithQuery(<ChangePasswordForm />);

    await fillAndSubmit('serve-and-volley', 'serve-and-volley');

    expect(
      await screen.findByText('Choose a password different from your current one'),
    ).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).not.toHaveBeenCalled());
  });
});
