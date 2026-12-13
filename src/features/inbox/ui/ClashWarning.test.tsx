import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isoDateSchema } from '@/shared/lib';
import { createTestQueryClient, renderWithQuery } from '@/shared/testing';
import { ClashWarning } from './ClashWarning';

const check = {
  date: isoDateSchema.parse('2026-11-12'),
  time: '10:00',
  durationMinutes: 90,
} as const;

function respondWith(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderWarning(): void {
  const client = createTestQueryClient();
  renderWithQuery(<ClashWarning check={check} timeZone="Europe/Warsaw" />, client);
}

afterEach(() => vi.unstubAllGlobals());

describe('ClashWarning', () => {
  it("names the player's own game at that time and says they can still send", async () => {
    const fetchMock = respondWith(
      Response.json({
        clash: {
          court: 'Park Jordana',
          startsAt: '2026-11-12T08:30:00.000Z',
          endsAt: '2026-11-12T10:00:00.000Z',
        },
      }),
    );
    renderWarning();

    expect(
      await screen.findByText(
        'You already have a game then: Thu 12 Nov · 09:30–11:00 at Park Jordana. You can still send.',
      ),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/me/clashes?date=2026-11-12&time=10%3A00&durationMinutes=90',
    );
  });

  it('says nothing when the time is free', async () => {
    const fetchMock = respondWith(Response.json({ clash: null }));
    renderWarning();

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('says the calendar could not be checked when the request fails', async () => {
    respondWith(Response.json({ kind: 'server', requestId: 'abc' }, { status: 500 }));
    renderWarning();

    expect(
      await screen.findByText("We couldn't check your calendar for this time."),
    ).toBeInTheDocument();
  });
});
