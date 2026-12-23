import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import {
  newGameSchema,
  ntrpRatingSchema,
  openGameQueries,
  openGameSchema,
  playerListingSchema,
  playerQueries,
  type OpenGame,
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

const games: readonly OpenGame[] = [
  openGameSchema.parse({
    id: 'g1',
    hostName: 'Piotr W.',
    hostInitials: 'PW',
    rating: 3.5,
    format: 'singles',
    day: 'Today',
    time: '19:00',
    court: 'Kazimierz Clay Club',
    district: 'Kazimierz',
    spotsOpen: 1,
    isMine: false,
    isJoined: false,
    joinedBy: [],
  }),
];

const courts = [
  { name: 'Kazimierz Clay Club', district: 'Kazimierz' },
  { name: 'Park Jordana', district: 'Krowodrza' },
];

type Loadable = 'games' | 'saved';

type FakeServer = {
  games: OpenGame[];
  saved: string[];
  /** What each change sent, as "DELETE /api/games/g1". */
  changes?: string[];
  failNext?: Response | Promise<Response>;
  /** Lists that answer every load with a server error. */
  failingLoads: ReadonlySet<Loadable>;
  /** Leaves every list load without an answer, as while a load is being retried. */
  loadsHang?: boolean;
};

function json(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function problemResponse(kind: string, status: number, message: string): Response {
  return json({ kind, message }, status);
}

/** A failure without its own message, so the page shows the one from `errorPolicy`. */
function failureOf(kind: ErrorKind, requestId?: string): Response {
  return json({ kind, ...(requestId !== undefined && { requestId }) }, errorPolicy[kind].status);
}

/** Stands in for the API: keeps games and saved players in memory and answers like the server does. */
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
      const path = new URL(String(input), 'http://localhost').pathname;
      const [, , resource, id, rest] = path.split('/');
      if (method !== 'GET') server.changes = [...(server.changes ?? []), `${method} ${path}`];
      const loadable = resource === 'me' ? 'saved' : 'games';
      if (method === 'GET' && server.loadsHang === true) return new Promise(() => undefined);
      if (method === 'GET' && server.failingLoads.has(loadable)) return failureOf('server');

      if (resource === 'me') return handleSaved(server, method, path.split('/')[4]);
      if (method === 'GET') return json(server.games);
      if (method === 'POST') return handleCreate(server, String(init?.body));

      const game = server.games.find((candidate) => candidate.id === id);
      if (game === undefined)
        return problemResponse('notFound', 404, 'This game no longer exists.');
      if (rest === undefined) {
        server.games = server.games.filter((candidate) => candidate.id !== id);
        return new Response(null, { status: 204 });
      }
      if (method === 'PUT' && game.spotsOpen === 0) {
        return problemResponse('conflict', 409, 'This game is full.');
      }
      const joined = method === 'PUT';
      const updated = openGameSchema.parse({
        ...game,
        isJoined: joined,
        spotsOpen: game.spotsOpen + (joined ? -1 : 1),
      });
      server.games = server.games.map((candidate) => (candidate.id === id ? updated : candidate));
      return json(updated);
    }),
  );
}

function handleSaved(server: FakeServer, method: string, id: string | undefined): Response {
  if (method === 'GET' || id === undefined) return json(server.saved);
  server.saved =
    method === 'PUT' ? [...server.saved, id] : server.saved.filter((saved) => saved !== id);
  return new Response(null, { status: 204 });
}

function handleCreate(server: FakeServer, body: string): Response {
  const offer = newGameSchema.parse(JSON.parse(body));
  const court = courts.find((candidate) => candidate.name === offer.court);
  const game = openGameSchema.parse({
    id: `mine-${server.games.length + 1}`,
    hostName: 'You',
    hostInitials: 'You',
    rating: offer.rating,
    format: offer.format,
    day: offer.day,
    time: offer.time,
    court: offer.court,
    district: court?.district ?? 'Kazimierz',
    spotsOpen: offer.format === 'doubles' ? 3 : 1,
    isMine: true,
    isJoined: false,
    joinedBy: [],
  });
  server.games = [game, ...server.games];
  return json(game, 201);
}

let server: FakeServer = { games: [], saved: [], failingLoads: new Set() };

type RenderOptions = {
  /** Lists the server render could not hand over, which also fail to load in the browser. */
  failingLoads?: readonly Loadable[];
  saved?: readonly string[];
  shownGames?: readonly OpenGame[];
};

function renderFinder(
  initialDialog?: 'offer' | 'quiz',
  { failingLoads = [], saved = [], shownGames = games }: RenderOptions = {},
): ReturnType<typeof userEvent.setup> {
  if (initialDialog !== undefined) navigation.setUrl(`/players?${initialDialog}=1`);
  server = { games: [...shownGames], saved: [...saved], failingLoads: new Set(failingLoads) };
  installFakeApi(server);
  const client = createTestQueryClient();
  if (!failingLoads.includes('games')) {
    client.setQueryData(openGameQueries.list().queryKey, server.games);
  }
  if (!failingLoads.includes('saved')) {
    client.setQueryData(playerQueries.saved().queryKey, server.saved);
  }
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
  return screen.getByText(/open games? match/).textContent ?? '';
}

function section(name: 'Players' | 'Open games'): HTMLElement {
  return screen.getByRole('region', { name: new RegExp(`^${name}`) });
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
    it('starts with the "At your level" list on and reports how many players and games match', async () => {
      const user = renderFinder();

      expect(screen.getByRole('button', { name: 'More filters · 1' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await openMoreFilters(user);
      expect(screen.getByRole('checkbox', { name: 'At your level' })).toBeChecked();
      expect(summary()).toBe('3 players and 1 open game match');
    });

    it('updates the result count when a list is switched on', async () => {
      const user = renderFinder();

      await openMoreFilters(user);
      await user.click(screen.getByRole('checkbox', { name: 'Free tonight' }));

      expect(summary()).toBe('1 player and 1 open game match');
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
      expect(summary()).toContain('1 open game');

      await user.click(within(list).getByRole('checkbox', { name: 'Park Jordana' }));
      expect(
        screen.getByRole('button', { name: 'District and court: 2 selected', hidden: true }),
      ).toBeVisible();
      expect(playerNames()).toEqual(['Piotr K.']);

      await user.click(within(list).getByRole('checkbox', { name: 'All of Kraków' }));
      expect(within(list).getByRole('checkbox', { name: 'Kazimierz' })).not.toBeChecked();
      expect(playerNames()).toHaveLength(4);
    });

    it('treats a ticked court as its district for players and as the court itself for games', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Clear filters' }));
      await user.click(screen.getByRole('button', { name: 'District and court: All of Kraków' }));

      await user.click(screen.getByRole('checkbox', { name: 'Kazimierz Clay Club' }));

      expect(playerNames()).toEqual(['Piotr K.']);
      expect(summary()).toBe('1 player and 1 open game match');

      await user.click(screen.getByRole('checkbox', { name: 'Kazimierz Clay Club' }));
      await user.click(screen.getByRole('checkbox', { name: 'Park Jordana' }));
      expect(summary()).toBe('0 players and 0 open games match');
    });

    it('shows every player after "Clear filters"', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(summary()).toContain('4 players');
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

      const alert = await within(section('Players')).findByRole('alert');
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

    it('shows all players in a grid with a sort control and goes back to the lists', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'See all' }));

      expect(screen.queryByRole('heading', { name: /Open games/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Sort/ })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /All lists/ }));

      expect(screen.getByRole('heading', { name: /Open games/ })).toBeInTheDocument();
    });

    it('sorts by distance in the grid', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'See all' }));
      await user.click(screen.getByRole('button', { name: /Sort/ }));
      await user.click(screen.getByRole('option', { name: 'Closest' }));

      expect(playerNames()[0]).toBe('Piotr K.');
    });
  });

  describe('open games', () => {
    it('joins and leaves a game', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Join game' }));

      expect(await screen.findByRole('button', { name: 'Joined' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByText('Full')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Joined' }));

      expect(await screen.findByText('1 spot open')).toBeInTheDocument();
    });

    it('says why joining failed and shows the game as the server has it', async () => {
      const user = renderFinder();
      server.games = server.games.map((game) => openGameSchema.parse({ ...game, spotsOpen: 0 }));

      await user.click(screen.getByRole('button', { name: 'Join game' }));

      const alert = await within(section('Open games')).findByRole('alert');
      expect(alert).toHaveTextContent('You did not join the game. This game is full.');
      expect(statusText()).not.toContain('You did not join');
      expect(await screen.findByText('Full')).toBeInTheDocument();
    });

    it('says why leaving failed and drops the message that you joined', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Join game' }));
      expect(await screen.findByText(/You joined the game/)).toBeInTheDocument();
      server.failNext = failureOf('unavailable');

      await user.click(await screen.findByRole('button', { name: 'Joined' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        `You did not leave the game. ${errorPolicy.unavailable.message}`,
      );
      expect(statusText()).not.toContain('You joined the game');
      expect(screen.getByRole('button', { name: 'Joined' })).toBeEnabled();
    });

    it('shows a reference only for a server error', async () => {
      const user = renderFinder();
      server.failNext = failureOf('conflict', 'a1b2c3d4-0000');
      await user.click(screen.getByRole('button', { name: 'Join game' }));
      expect(await screen.findByRole('alert')).not.toHaveTextContent('Reference');

      server.failNext = failureOf('server', 'a1b2c3d4-0000');
      await user.click(await screen.findByRole('button', { name: 'Join game' }));

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('Reference: a1b2c3d4'),
      );
    });

    it('clears the error when the next action starts, in either list', async () => {
      const user = renderFinder();
      server.failNext = failureOf('server');
      await user.click(screen.getByRole('button', { name: 'Join game' }));
      await screen.findByRole('alert');
      // The next request never answers, so only its start can clear the error.
      server.failNext = new Promise<Response>(() => undefined);

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    describe('who joined', () => {
      const [openGame] = games;

      function gameWith(overrides: Partial<OpenGame>): readonly OpenGame[] {
        return [openGameSchema.parse({ ...openGame, ...overrides })];
      }

      const myGame = gameWith({
        hostName: 'You',
        isMine: true,
        format: 'doubles',
        spotsOpen: 1,
        joinedBy: ['Ana K.', 'Ben L.'],
      });

      it('shows the host the names and the spots left', () => {
        renderFinder(undefined, { shownGames: myGame });

        expect(screen.getByText('Joined: Ana K., Ben L.')).toBeInTheDocument();
        expect(screen.getByText('1 spot open')).toBeInTheDocument();
      });

      it('shows a player who joined the others in the game, and a stranger nobody', () => {
        renderFinder(undefined, {
          shownGames: [
            ...gameWith({ id: 'g1', isJoined: true, joinedBy: ['Ben L.'] }),
            ...gameWith({ id: 'g2' }),
          ],
        });

        expect(screen.getAllByText(/joined/i).map((node) => node.textContent)).toEqual(
          expect.arrayContaining(['Also joined: Ben L.', 'Joined']),
        );
        expect(screen.queryByText('Nobody has joined yet')).not.toBeInTheDocument();
      });

      it('asks before cancelling a game others joined, and keeps it when you change your mind', async () => {
        const user = renderFinder(undefined, { shownGames: myGame });

        await user.click(screen.getByRole('button', { name: 'Remove' }));

        const dialog = screen.getByRole('dialog', { name: 'Cancel this game?' });
        expect(dialog).toHaveTextContent('Ana K. and Ben L. joined your game');
        await user.click(within(dialog).getByRole('button', { name: 'Keep game' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(server.changes).toBeUndefined();
      });

      it('cancels it once you confirm', async () => {
        const user = renderFinder(undefined, { shownGames: myGame });

        await user.click(screen.getByRole('button', { name: 'Remove' }));
        await user.click(screen.getByRole('button', { name: 'Cancel game' }));

        await waitFor(() => expect(screen.queryByText('Your post')).not.toBeInTheDocument());
        expect(server.changes).toEqual(['DELETE /api/games/g1']);
      });
    });

    it('says why removing your game failed and keeps the game', async () => {
      const user = renderFinder('offer');
      await user.click(screen.getByRole('button', { name: 'Post my game' }));
      await user.click(await screen.findByRole('button', { name: 'Remove' }));
      expect(await screen.findByText('Your game was removed.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.click(screen.getByRole('button', { name: 'Post my game' }));
      server.failNext = failureOf('server');
      await user.click(await screen.findByRole('button', { name: 'Remove' }));

      const alert = await within(section('Open games')).findByRole('alert');
      expect(alert).toHaveTextContent(`Your game was not removed. ${errorPolicy.server.message}`);
      expect(statusText()).not.toContain('was not removed');
      expect(screen.getByText('Your post')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled();
    });

    it('shows a failed removal without waiting for the games to load again', async () => {
      const user = renderFinder('offer');
      await user.click(screen.getByRole('button', { name: 'Post my game' }));
      const remove = await screen.findByRole('button', { name: 'Remove' });
      server.failNext = failureOf('unavailable');
      server.loadsHang = true;

      await user.click(remove);

      expect(await screen.findByRole('alert')).toHaveTextContent('Your game was not removed.');
      expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled();
    });
  });

  describe('lists that do not load', () => {
    it('says that open games did not load instead of showing none, and loads them on Try again', async () => {
      const user = renderFinder(undefined, { failingLoads: ['games'] });
      expect(screen.getByText('Loading open games…')).toBeInTheDocument();
      expect(screen.queryByText(/open games? match/)).not.toBeInTheDocument();

      const alert = await within(section('Open games')).findByRole('alert');
      expect(within(alert).getByRole('heading')).toHaveTextContent('Open games did not load');
      expect(alert).toHaveTextContent(errorPolicy.server.message);
      expect(screen.getByRole('heading', { level: 2, name: 'Open games' })).toBeInTheDocument();
      expect(statusText()).toContain('3 players match');
      expect(statusText()).not.toContain('open game');

      server.failingLoads = new Set();
      await user.click(within(alert).getByRole('button', { name: 'Try again' }));

      expect(await screen.findByRole('button', { name: 'Join game' })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(summary()).toBe('3 players and 1 open game match');
    });

    it('loads the other games after you post one to a list that did not load', async () => {
      const user = renderFinder('offer', { failingLoads: ['games'] });
      await screen.findByText('Open games did not load');
      server.failingLoads = new Set();

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(await screen.findByRole('button', { name: 'Join game' })).toBeInTheDocument();
      expect(screen.getByText('Your post')).toBeInTheDocument();
    });

    it('keeps the players and turns bookmarks off when saved players did not load', async () => {
      const user = renderFinder(undefined, { failingLoads: ['saved'], saved: ['Piotr'] });

      const alert = await within(section('Players')).findByRole('alert');
      expect(within(alert).getByRole('heading')).toHaveTextContent('Saved players did not load');
      expect(playerNames()).toEqual(['Marta K.', 'Piotr K.', 'Kuba K.']);
      expect(screen.getByRole('button', { name: 'Save Piotr K.' })).toBeDisabled();

      server.failingLoads = new Set();
      await user.click(within(alert).getByRole('button', { name: 'Try again' }));

      const bookmark = screen.getByRole('button', { name: 'Save Piotr K.' });
      await waitFor(() => expect(bookmark).toBeEnabled());
      expect(bookmark).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not say that you saved nobody when saved players did not load', async () => {
      const user = renderFinder(undefined, { failingLoads: ['saved'], saved: ['Piotr'] });
      await screen.findByText('Saved players did not load');

      await openMoreFilters(user);
      await user.click(screen.getByRole('checkbox', { name: 'Saved players' }));

      expect(summary()).toBe('1 open game matches');
      expect(screen.getByRole('heading', { level: 2, name: 'Players' })).toBeInTheDocument();
    });

    it('keeps the games on screen when a refresh fails, and refreshes them on Try again', async () => {
      const user = renderFinder();
      server.failNext = failureOf('conflict');
      server.failingLoads = new Set(['games']);

      await user.click(screen.getByRole('button', { name: 'Join game' }));

      const games = section('Open games');
      const retry = await within(games).findByRole('button', { name: 'Try again' });
      expect(within(games).getByRole('status')).toHaveTextContent(errorPolicy.server.message);
      expect(within(games).getByRole('button', { name: 'Join game' })).toBeInTheDocument();

      server.failingLoads = new Set();
      await user.click(retry);

      await waitFor(() => expect(within(games).queryByRole('status')).not.toBeInTheDocument());
    });

    it('keeps the bookmarks on screen when a refresh of saved players fails', async () => {
      const user = renderFinder(undefined, { saved: ['Marta'] });
      server.failingLoads = new Set(['saved']);

      await user.click(screen.getByRole('button', { name: 'Save Piotr K.' }));

      const list = section('Players');
      expect(await within(list).findByRole('status')).toHaveTextContent(errorPolicy.server.message);
      for (const name of ['Save Marta K.', 'Save Piotr K.']) {
        expect(within(list).getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      }
    });
  });

  describe('offering yourself as a player', () => {
    it('opens a dialog with the form', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));

      const dialog = screen.getByRole('dialog', { name: 'Offer myself as a player' });
      expect(within(dialog).getByRole('button', { name: /Day/ })).toHaveTextContent('Today');
      expect(within(dialog).getByText('Today · 18:30')).toBeInTheDocument();
      expect(
        within(dialog).getByText(/Singles · NTRP 3\.5 · Kazimierz Clay Club/),
      ).toBeInTheDocument();
    });

    it('closes on Escape and returns focus to the button that opened it', async () => {
      const user = renderFinder();
      const trigger = screen.getByRole('button', { name: 'Offer a game' });

      await user.click(trigger);
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it('closes with the close button', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.click(screen.getByRole('button', { name: 'Close' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('adds the posted game first, marked as yours, and lets you remove it', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const gameCards = screen
        .getAllByRole('heading', { level: 3 })
        .filter((heading) => /Club|Park/.test(heading.textContent ?? ''));
      expect(gameCards[0]).toHaveTextContent('Kazimierz Clay Club');
      expect(screen.getByText('Your post')).toBeInTheDocument();
      expect(screen.getByText('Nobody has joined yet')).toBeInTheDocument();
      expect(summary()).toContain('2 open games');

      await user.click(screen.getByRole('button', { name: 'Remove' }));

      await waitFor(() => expect(screen.queryByText('Your post')).not.toBeInTheDocument());
      expect(summary()).toContain('1 open game');
    });

    it('shows the server message for a select field, such as a time that has passed', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Bring balls');
      server.failNext = json(
        { kind: 'validation', fieldErrors: { time: 'Choose a time that has not passed.' } },
        422,
      );

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Choose a time that has not passed.',
      );
      expect(screen.getByRole('dialog', { name: 'Offer myself as a player' })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('Bring balls');
    });

    it('does not show an old error when the form is opened again', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      server.failNext = problemResponse('server', 500, 'Something went wrong on our side.');
      await user.click(screen.getByRole('button', { name: 'Post my game' }));
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: 'Close' }));
      await user.click(screen.getByRole('button', { name: 'Offer a game' }));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps the form open with everything typed and shows the error when posting fails', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Bring balls');
      server.failNext = problemResponse('server', 500, 'Something went wrong on our side.');

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Something went wrong on our side.',
      );
      expect(screen.getByRole('dialog', { name: 'Offer myself as a player' })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('Bring balls');
    });

    it('uses the court chosen in the form', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      await user.click(screen.getByRole('button', { name: /Court/ }));
      await user.click(screen.getByRole('option', { name: 'Park Jordana' }));

      expect(screen.getByText(/Singles · NTRP 3\.5 · Park Jordana/)).toBeInTheDocument();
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
      renderFinder('quiz');

      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('goes back one question without losing the earlier answers', async () => {
      const user = renderFinder('quiz');
      const dialog = screen.getByRole('dialog');

      await user.click(within(dialog).getByRole('button', { name: 'Less than 6 months' }));
      expect(within(dialog).getByText("What's my level? · 2 of 6")).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Back' }));

      expect(within(dialog).getByText("What's my level? · 1 of 6")).toBeInTheDocument();
    });

    it('shows the estimated level and how many players are near it', async () => {
      const user = renderFinder('quiz');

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
      const user = renderFinder('quiz');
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
      const user = renderFinder('quiz');
      await answerEveryQuestion(
        user,
        /^(Less than 6 months|I can keep 3 or 4|A soft serve|I rarely come|I avoid it|I have never)/,
      );

      await user.click(screen.getByRole('button', { name: 'Retake' }));

      expect(screen.getByText("What's my level? · 1 of 6")).toBeInTheDocument();
    });
  });

  describe('dialogs in the address', () => {
    it('puts ?offer=1 in the address when the offer form opens and removes it when it closes', async () => {
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      expect(navigation.current()).toBe('/players?offer=1');
      expect(screen.getByRole('dialog', { name: 'Offer myself as a player' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(navigation.current()).toBe('/players');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes the form after posting and clears the address', async () => {
      const user = renderFinder('offer');

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(navigation.current()).toBe('/players');
    });

    it('opens the form when the address changes to ?offer=1, such as from the header shortcut', () => {
      renderFinder();

      act(() => navigation.setUrl('/players?offer=1'));

      expect(screen.getByRole('dialog', { name: 'Offer myself as a player' })).toBeInTheDocument();
    });

    it('keeps other parameters when a dialog opens and closes', async () => {
      navigation.setUrl('/players?from=home');
      const user = renderFinder();

      await user.click(screen.getByRole('button', { name: 'Offer a game' }));
      expect(navigation.current()).toBe('/players?from=home&offer=1');

      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(navigation.current()).toBe('/players?from=home');
    });

    it('puts ?quiz=1 in the address while the level quiz is open', async () => {
      const user = renderFinder();
      await user.click(screen.getByRole('button', { name: /More filters/ }));

      await user.click(screen.getByRole('button', { name: 'Not sure? Take the quiz' }));

      expect(navigation.current()).toBe('/players?quiz=1');
    });
  });

  describe('opening a dialog on arrival', () => {
    it('opens the offer form when the page asks for it', () => {
      renderFinder('offer');

      expect(screen.getByRole('dialog', { name: 'Offer myself as a player' })).toBeInTheDocument();
    });
  });

  it('renders the sidebar next to the lists', () => {
    renderFinder();

    expect(screen.getByRole('complementary', { name: 'Side panel' })).toBeInTheDocument();
  });
});
