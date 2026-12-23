import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  ntrpRatingSchema,
  playerListingSchema,
  playerQueries,
  type PlayerListing,
} from '@/entities/player';
import { conversationQueries } from '@/entities/conversation';
import { courtQueries } from '@/entities/court';
import { errorPolicy, type ErrorKind } from '@/shared/api';
import {
  createTestQueryClient,
  createTestSocket,
  renderWithQuery,
  TestRealtime,
} from '@/shared/testing';
import { InboxProvider } from '@/features/inbox';
import { PlayerFinder } from '../index';

const navigation = await vi.hoisted(async () => {
  const { createNavigation } = await import('@/shared/testing');
  return createNavigation('/players');
});
vi.mock('next/navigation', () => navigation.module);

const onSend = vi.fn();

beforeEach(() => {
  navigation.setUrl('/players');
  onSend.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

function player(
  id: string,
  overrides: Partial<z.input<typeof playerListingSchema>> = {},
): PlayerListing {
  return playerListingSchema.parse({
    id,
    name: `${id} K.`,
    age: 30,
    rating: 3.5,
    district: 'Podgórze',
    distanceKm: 2,
    fitPercent: 80,
    playStyle: 'Match play',
    formats: ['singles', 'doubles'],
    times: [],
    freeTonight: false,
    online: false,
    isNew: false,
    wantsDoublesPartner: false,
    ...overrides,
  });
}

const players = [
  player('Marta', { fitPercent: 94, freeTonight: true, online: true }),
  player('Piotr', { fitPercent: 91, district: 'Kazimierz', distanceKm: 0.9 }),
  player('Kuba', { rating: 4, fitPercent: 86 }),
  player('Dawid', { rating: 2.5, fitPercent: 70 }),
];

const courts = [
  { name: 'Kazimierz Clay Club', district: 'Kazimierz' },
  { name: 'Park Jordana', district: 'Krowodrza' },
];

type FakeServer = {
  saved: string[];
  failNext?: Response | Promise<Response>;
  /** Answers every load of the saved players with a server error. */
  failsLoads: boolean;
  /** Leaves every load without an answer, as while a load is being retried. */
  loadsHang?: boolean;
};

function json(body: z.core.util.JSONType, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

/** A failure without its own message, so the page shows the one from `errorPolicy`. */
function failureOf(kind: ErrorKind, requestId?: string): Response {
  return json({ kind, ...(requestId !== undefined && { requestId }) }, errorPolicy[kind].status);
}

/** Stands in for the API: keeps the saved players in memory and answers like the server does. */
function installFakeApi(server: FakeServer): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (server.failNext !== undefined) {
        const failure = server.failNext;
        server.failNext = undefined;
        return failure;
      }
      const method = init?.method ?? 'GET';
      const [, , resource, , id] = new URL(String(input), 'http://localhost').pathname.split('/');
      if (method === 'GET' && server.loadsHang === true) return new Promise(() => undefined);
      if (resource !== 'me') return json([]);
      if (method === 'GET' && server.failsLoads) return failureOf('server');
      return handleSaved(server, method, id);
    }),
  );
}

function handleSaved(server: FakeServer, method: string, id: string | undefined): Response {
  if (method === 'GET' || id === undefined) return json(server.saved);
  server.saved =
    method === 'PUT' ? [...server.saved, id] : server.saved.filter((saved) => saved !== id);
  return new Response(null, { status: 204 });
}

let server: FakeServer = { saved: [], failsLoads: false };

type RenderOptions = {
  /** Opens the page at `?quiz=1`. */
  isQuizOpen?: boolean;
  /** The server render could not hand over the saved players, and the browser cannot load them. */
  failsLoads?: boolean;
  saved?: readonly string[];
};

function renderFinder({
  isQuizOpen = false,
  failsLoads = false,
  saved = [],
}: RenderOptions = {}): ReturnType<typeof userEvent.setup> {
  if (isQuizOpen) navigation.setUrl('/players?quiz=1');
  server = { saved: [...saved], failsLoads };
  installFakeApi(server);
  const client = createTestQueryClient();
  if (!failsLoads) client.setQueryData(playerQueries.saved().queryKey, server.saved);
  client.setQueryData(conversationQueries.list().queryKey, []);
  client.setQueryData(courtQueries.list().queryKey, courts);
  renderWithQuery(
    <TestRealtime socket={createTestSocket({ onSend })}>
      <InboxProvider
        viewer={{ id: '00000000-0000-4000-8000-000000000001', timezone: 'Europe/Warsaw' }}
      >
        <PlayerFinder
          players={players}
          courts={courts}
          viewerRating={ntrpRatingSchema.parse(3.5)}
          aside={<aside aria-label="Side panel">Side content</aside>}
        />
      </InboxProvider>
    </TestRealtime>,
    client,
  );
  return userEvent.setup();
}

async function openMoreFilters(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: /More filters/ }));
}

function summary(): string {
  return screen.getByText(/players? match/).textContent ?? '';
}

function playerList(): HTMLElement {
  return screen.getByRole('region', { name: /^Players/ });
}

/** Everything the live regions announce politely, to check that an alert is not repeated there. */
function statusText(): string {
  return screen
    .queryAllByRole('status')
    .map((status) => status.textContent ?? '')
    .join(' ');
}

function playerNames(): readonly string[] {
  return screen
    .getAllByRole('heading', { level: 3, hidden: true })
    .map((heading) => heading.textContent ?? '')
    .filter((name) => name.includes(' K.'));
}

describe('PlayerFinder', () => {
  describe('filters', () => {
    it('starts with the "At your level" list on and reports how many players match', async () => {
      const user = renderFinder();

      expect(screen.getByRole('button', { name: 'More filters · 1' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await openMoreFilters(user);
      expect(screen.getByRole('checkbox', { name: 'At your level' })).toBeChecked();
      expect(summary()).toBe('3 players match');
    });

    it('updates the result count when a list is switched on', async () => {
      const user = renderFinder();

      await openMoreFilters(user);
      await user.click(screen.getByRole('checkbox', { name: 'Free tonight' }));

      expect(summary()).toBe('1 player matches');
      expect(playerNames()).toEqual(['Marta K.']);
    });

    it('lists courts under their districts in one dropdown with checkboxes', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'District and court: All of Kraków' }));

      const list = screen.getByRole('dialog', { name: 'District and court' });
      const labels = within(list)
        .getAllByRole('checkbox')
        .map((box) => box.closest('label')?.textContent ?? '');
      expect(labels).toEqual([
        'All of Kraków',
        'Kazimierz',
        'Kazimierz Clay Club',
        'Krowodrza',
        'Park Jordana',
        'Podgórze',
      ]);
    });

    it('filters by every ticked district or court and goes back to all of Kraków', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      await user.click(screen.getByRole('button', { name: 'District and court: All of Kraków' }));
      const list = screen.getByRole('dialog', { name: 'District and court' });
      expect(within(list).getByRole('checkbox', { name: 'All of Kraków' })).toBeChecked();

      await user.click(within(list).getByRole('checkbox', { name: 'Kazimierz' }));

      expect(within(list).getByRole('checkbox', { name: 'All of Kraków' })).not.toBeChecked();
      expect(playerNames()).toEqual(['Piotr K.']);

      await user.click(within(list).getByRole('checkbox', { name: 'Park Jordana' }));
      expect(
        screen.getByRole('button', { name: 'District and court: 2 selected', hidden: true }),
      ).toBeVisible();
      expect(playerNames()).toEqual(['Piotr K.']);

      await user.click(within(list).getByRole('checkbox', { name: 'All of Kraków' }));
      expect(within(list).getByRole('checkbox', { name: 'Kazimierz' })).not.toBeChecked();
      expect(playerNames()).toHaveLength(4);
    });

    it('treats a ticked court as the district it is in', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      await user.click(screen.getByRole('button', { name: 'District and court: All of Kraków' }));

      await user.click(screen.getByRole('checkbox', { name: 'Kazimierz Clay Club' }));

      expect(playerNames()).toEqual(['Piotr K.']);
      expect(summary()).toBe('1 player matches');

      await user.click(screen.getByRole('checkbox', { name: 'Kazimierz Clay Club' }));
      await user.click(screen.getByRole('checkbox', { name: 'Park Jordana' }));
      expect(summary()).toBe('0 players match');
    });

    it('shows every player after "Clear filters"', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(summary()).toBe('4 players match');
      await openMoreFilters(user);
      expect(screen.getByRole('checkbox', { name: 'At your level' })).not.toBeChecked();
    });

    it('narrows the players when a level is chosen in the level select', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: /Level/ }));
      await user.click(screen.getByRole('option', { name: '4.0' }));

      expect(playerNames()).toEqual(['Kuba K.']);
    });

    it('filters by the search text', async () => {
      const user = renderFinder();

      await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'kazim');

      expect(playerNames()).toEqual(['Piotr K.']);
    });

    it('filters by a format chip', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Tonight' }));

      expect(playerNames()).toEqual(['Marta K.']);
    });

    it('keeps the level of the viewer under "More filters"', async () => {
      const user = renderFinder();

      await openMoreFilters(user);

      expect(screen.getByRole('button', { name: /I play at/ })).toHaveTextContent('3.5');
    });

    it('lists players best fit first', () => {
      renderFinder();

      expect(playerNames()).toEqual(['Marta K.', 'Piotr K.', 'Kuba K.']);
    });
  });

  describe('players', () => {
    it('shows the facts on a player card', () => {
      renderFinder();

      const card = screen.getByRole('heading', { name: 'Marta K.' }).closest('li');
      expect(card).not.toBeNull();
      if (card === null) return;
      expect(within(card).getByText('NTRP 3.5')).toBeInTheDocument();
      expect(within(card).getByText('Free tonight')).toBeInTheDocument();
      expect(within(card).getByText(/Podgórze · 2\.0 km · 94% fit/)).toBeInTheDocument();
      expect(within(card).getByText('Singles / Doubles')).toBeInTheDocument();
    });

    it('saves a player and lists them under "Saved players"', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      expect(await screen.findByText('Piotr K. saved.')).toBeInTheDocument();
      await openMoreFilters(user);
      await user.click(screen.getByRole('checkbox', { name: 'At your level' }));
      await user.click(screen.getByRole('checkbox', { name: 'Saved players' }));

      expect(screen.getByRole('button', { name: 'Save Piotr K.' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(playerNames()).toEqual(['Piotr K.']);
      expect(server.saved).toHaveLength(1);
    });

    it('puts the bookmark back and says so when saving fails', async () => {
      const user = renderFinder();
      server.failNext = failureOf('server', 'a1b2c3d4-0000');

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      const alert = await within(playerList()).findByRole('alert');
      expect(alert).toHaveTextContent(`Piotr K. was not updated. ${errorPolicy.server.message}`);
      expect(alert).toHaveTextContent('Reference: a1b2c3d4');
      expect(statusText()).not.toContain('was not updated');
      expect(screen.getByRole('button', { name: 'Save Piotr K.' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });

    it('shows a failed save in the grid of all players too', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'See all' }));
      server.failNext = failureOf('server');

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Piotr K. was not updated.');
    });

    it('shows a failed save without waiting for the saved players to load again', async () => {
      const user = renderFinder();
      server.failNext = failureOf('unavailable');
      server.loadsHang = true;

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Piotr K. was not updated.');
    });

    it('shows a save that fails after the next one has started', async () => {
      const user = renderFinder();
      let answer: (response: Response) => void = () => undefined;
      server.failNext = new Promise<Response>((resolve) => {
        answer = resolve;
      });

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      await waitFor(() => expect(server.failNext).toBeUndefined());
      await user.click(screen.getByRole('button', { name: 'Save Kuba K.' }));
      expect(await screen.findByText('Kuba K. saved.')).toBeInTheDocument();
      answer(failureOf('server'));

      expect(await screen.findByRole('alert')).toHaveTextContent('Piotr K. was not updated.');
    });

    it('opens the chat with the invite form when you press "Let\'s play"', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: "Let's play with Piotr K." }));

      const chat = screen.getByRole('dialog', { name: 'Messages' });
      expect(within(chat).getByRole('heading', { name: 'Piotr K.' })).toBeInTheDocument();
      expect(within(chat).getByText('No game agreed yet')).toBeInTheDocument();
      expect(within(chat).getByRole('form', { name: 'Propose a court' })).toBeInTheDocument();
      expect(within(chat).getByText('Say hi to Piotr.')).toBeInTheDocument();
    });

    it('offers the courts of the city and sends the chosen invite as a message', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: "Let's play with Marta K." }));
      const chat = screen.getByRole('dialog', { name: 'Messages' });

      await user.click(within(chat).getByRole('button', { name: /Time/ }));
      await user.click(screen.getByRole('option', { name: '18:00' }));
      await user.click(within(chat).getByRole('button', { name: /Send "let's play" invite/ }));

      expect(onSend).toHaveBeenCalledWith(
        expect.objectContaining({
          invite: {
            court: courts[0]?.name,
            date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
            time: '18:00',
            durationMinutes: 90,
          },
        }),
        expect.any(Function),
        expect.any(Function),
      );
    });

    it('drops the message that a player was saved when the next change fails', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      expect(await screen.findByText('Piotr K. saved.')).toBeInTheDocument();
      server.failNext = failureOf('unavailable');

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        `Piotr K. was not updated. ${errorPolicy.unavailable.message}`,
      );
      expect(statusText()).not.toContain('Piotr K. saved.');
    });

    it('shows a reference only for a server error', async () => {
      const user = renderFinder();
      server.failNext = failureOf('conflict', 'a1b2c3d4-0000');
      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      expect(await screen.findByRole('alert')).not.toHaveTextContent('Reference');

      server.failNext = failureOf('server', 'a1b2c3d4-0000');
      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('Reference: a1b2c3d4'),
      );
    });

    it('clears the error when the next save starts', async () => {
      const user = renderFinder();
      server.failNext = failureOf('server');
      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      await screen.findByRole('alert');
      // The next request never answers, so only its start can clear the error.
      server.failNext = new Promise<Response>(() => undefined);

      await user.click(screen.getByRole('button', { name: 'Save Kuba K.' }));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows all players in a grid with a sort control and goes back to the row', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'See all' }));

      expect(screen.queryByRole('button', { name: 'Next players' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Sort/ })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Back' }));

      expect(screen.getByRole('button', { name: 'Next players' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Sort/ })).not.toBeInTheDocument();
    });

    it('sorts by distance in the grid', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'See all' }));
      await user.click(screen.getByRole('button', { name: /Sort/ }));
      await user.click(screen.getByRole('option', { name: 'Closest' }));

      expect(playerNames()[0]).toBe('Piotr K.');
    });
  });

  describe('saved players that do not load', () => {
    it('keeps the players and turns bookmarks off when saved players did not load', async () => {
      const user = renderFinder({ failsLoads: true, saved: ['Piotr'] });

      const alert = await within(playerList()).findByRole('alert');
      expect(within(alert).getByRole('heading')).toHaveTextContent('Saved players did not load');
      expect(playerNames()).toEqual(['Marta K.', 'Piotr K.', 'Kuba K.']);
      expect(screen.getByRole('button', { name: 'Save Piotr K.' })).toBeDisabled();

      server.failsLoads = false;
      await user.click(within(alert).getByRole('button', { name: 'Try again' }));

      const bookmark = screen.getByRole('button', { name: 'Save Piotr K.' });
      await waitFor(() => expect(bookmark).toBeEnabled());
      expect(bookmark).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not say that you saved nobody when saved players did not load', async () => {
      const user = renderFinder({ failsLoads: true, saved: ['Piotr'] });
      await screen.findByText('Saved players did not load');

      await openMoreFilters(user);
      await user.click(screen.getByRole('checkbox', { name: 'Saved players' }));

      expect(screen.queryByText(/players? match/)).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Players' })).toBeInTheDocument();
    });

    it('takes the notice away when Try again brings the saved players up to date', async () => {
      const user = renderFinder({ saved: ['Marta'] });
      server.failsLoads = true;
      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));
      const retry = await within(playerList()).findByRole('button', { name: 'Try again' });

      server.failsLoads = false;
      await user.click(retry);

      await waitFor(() =>
        expect(within(playerList()).queryByRole('status')).not.toBeInTheDocument(),
      );
    });

    it('keeps the bookmarks on screen when a refresh of saved players fails', async () => {
      const user = renderFinder({ saved: ['Marta'] });
      server.failsLoads = true;

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      const list = playerList();
      expect(await within(list).findByRole('status')).toHaveTextContent(errorPolicy.server.message);
      for (const name of ['Save Marta K.', 'Save Piotr K.']) {
        expect(within(list).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      }
    });
  });

  describe('level quiz', () => {
    async function answerEveryQuestion(
      user: ReturnType<typeof userEvent.setup>,
      option: RegExp,
    ): Promise<void> {
      const dialog = screen.getByRole('dialog');
      for (let step = 0; step < 6; step += 1) {
        await user.click(within(dialog).getAllByRole('button', { name: option })[0] ?? dialog);
      }
    }

    it('opens from the link next to "I play at"', async () => {
      const user = renderFinder();

      await openMoreFilters(user);
      await user.click(screen.getByRole('button', { name: 'Not sure? Take the quiz' }));

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText("What's my level? · 1 of 6")).toBeInTheDocument();
      expect(within(dialog).getByRole('heading', { name: 'How long have you been playing?' }));
      expect(within(dialog).getByRole('progressbar', { name: 'Quiz progress' })).toHaveAttribute(
        'aria-valuenow',
        '0',
      );
    });

    it('opens on arrival when the page asks for it', () => {
      renderFinder({ isQuizOpen: true });

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('goes back one question without losing the earlier answers', async () => {
      const user = renderFinder({ isQuizOpen: true });
      const dialog = screen.getByRole('dialog');

      await user.click(within(dialog).getByRole('button', { name: 'Less than 6 months' }));
      expect(within(dialog).getByText("What's my level? · 2 of 6")).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Back' }));

      expect(within(dialog).getByText("What's my level? · 1 of 6")).toBeInTheDocument();
    });

    it('shows the estimated level and how many players are near it', async () => {
      const user = renderFinder({ isQuizOpen: true });

      await answerEveryQuestion(
        user,
        /^(Less than 6 months|I can keep 3 or 4|A soft serve|I rarely come|I avoid it|I have never)/,
      );

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Your estimated level')).toBeInTheDocument();
      expect(within(dialog).getByText('2.5')).toBeInTheDocument();
      expect(within(dialog).getByText('1 player')).toBeInTheDocument();
    });

    it('sets "I play at" to the result when you use it', async () => {
      const user = renderFinder({ isQuizOpen: true });
      await answerEveryQuestion(
        user,
        /^(Less than 6 months|I can keep 3 or 4|A soft serve|I rarely come|I avoid it|I have never)/,
      );

      await user.click(screen.getByRole('button', { name: 'Use NTRP 2.5' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await openMoreFilters(user);
      expect(screen.getByRole('button', { name: /I play at/ })).toHaveTextContent('2.5');
    });

    it('starts again from the first question on Retake', async () => {
      const user = renderFinder({ isQuizOpen: true });
      await answerEveryQuestion(
        user,
        /^(Less than 6 months|I can keep 3 or 4|A soft serve|I rarely come|I avoid it|I have never)/,
      );

      await user.click(screen.getByRole('button', { name: 'Retake' }));

      expect(screen.getByText("What's my level? · 1 of 6")).toBeInTheDocument();
    });
  });

  describe('the quiz in the address', () => {
    it('puts ?quiz=1 in the address when the quiz opens and removes it when it closes', async () => {
      const user = renderFinder();
      await openMoreFilters(user);

      await user.click(screen.getByRole('button', { name: 'Not sure? Take the quiz' }));
      expect(navigation.current()).toBe('/players?quiz=1');

      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(navigation.current()).toBe('/players');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('opens the quiz when the address changes to ?quiz=1, such as from a link', () => {
      renderFinder();

      act(() => navigation.setUrl('/players?quiz=1'));

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('keeps other parameters when the quiz opens and closes', async () => {
      navigation.setUrl('/players?from=home');
      const user = renderFinder();
      await openMoreFilters(user);

      await user.click(screen.getByRole('button', { name: 'Not sure? Take the quiz' }));
      expect(navigation.current()).toBe('/players?from=home&quiz=1');

      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(navigation.current()).toBe('/players?from=home');
    });
  });

  it('renders the sidebar next to the players', () => {
    renderFinder();

    expect(screen.getByRole('complementary', { name: 'Side panel' })).toBeInTheDocument();
  });
});
