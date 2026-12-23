import type { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationQueries } from '@/entities/conversation';
import { calendarQueries, gamePlayerSchema, type GamePlayer } from '@/entities/game';
import { noteQueries, type Note } from '@/entities/note';
import {
  newGameSchema,
  ntrpRatingSchema,
  openGameQueries,
  openGameSchema,
} from '@/entities/player';
import { errorPolicy } from '@/shared/api';
import { InboxProvider } from '@/features/inbox';
import { createTestQueryClient, renderWithQuery, TestRealtime } from '@/shared/testing';
import {
  calendarEventSchema,
  isoDateSchema,
  type CalendarEvent,
  type IsoDate,
  visibleRange,
  weekOffsetFor,
} from '../index';
import { MonthCalendar } from './MonthCalendar';

const navigation = await vi.hoisted(async () => {
  const { createNavigation } = await import('@/shared/testing');
  return createNavigation('/calendar');
});
vi.mock('next/navigation', () => navigation.module);

const today = isoDateSchema.parse('2026-11-02');

const courts = [
  { name: 'Kazimierz Clay Club', district: 'Kazimierz' },
  { name: 'Park Jordana', district: 'Krowodrza' },
];

function person(n: number, name: string): GamePlayer {
  return gamePlayerSchema.parse({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    name,
    initials: name.slice(0, 1),
    subtitle: 'NTRP 3.5 · Kazimierz',
  });
}

const events: readonly CalendarEvent[] = [
  calendarEventSchema.parse({
    id: 'g1',
    kind: 'game',
    date: '2026-11-02',
    time: '19:00',
    endsAt: '2026-11-02T19:30:00.000Z',
    title: 'Piotr W.',
    court: 'Kazimierz Clay Club',
    confirmed: true,
    canLeave: false,
    players: [person(1, 'Piotr W.')],
  }),
  calendarEventSchema.parse({
    id: 'o1',
    kind: 'open',
    date: '2026-11-02',
    time: '20:00',
    endsAt: '2026-11-02T20:30:00.000Z',
    host: 'Kuba S.',
    court: 'Park Jordana',
    format: 'Singles',
  }),
  calendarEventSchema.parse({
    id: 'g2',
    kind: 'game',
    date: '2026-11-11',
    time: '18:00',
    endsAt: '2026-11-11T18:30:00.000Z',
    title: 'Singles game',
    court: 'Park Jordana',
    confirmed: false,
    canLeave: false,
    players: [],
    spotsOpen: 1,
  }),
  calendarEventSchema.parse({
    id: 't1',
    kind: 'tournament',
    date: '2026-11-15',
    name: 'Kraków Autumn Open',
    venue: 'Cracovia Tennis Club',
  }),
];

beforeEach(() => {
  navigation.setUrl('/calendar');
  respondWith(() => Response.json(events));
});
afterEach(() => vi.unstubAllGlobals());

function respondWith(response: () => Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response()),
  );
}

type FakeServer = {
  events: readonly CalendarEvent[];
  answerParticipation?: () => Promise<Response>;
  answerOffer?: () => Promise<Response>;
};

function joinedGame(event: CalendarEvent): CalendarEvent {
  if (event.kind !== 'open') return event;
  return calendarEventSchema.parse({
    ...event,
    kind: 'game',
    title: event.host,
    confirmed: true,
    canLeave: true,
    players: [person(2, event.host)],
    spotsOpen: 0,
  });
}

function openGame(event: CalendarEvent): CalendarEvent {
  if (event.kind !== 'game' || !event.canLeave) return event;
  return calendarEventSchema.parse({
    ...event,
    kind: 'open',
    host: event.title,
    format: 'Singles',
  });
}

/** Saves an offered game for today, whatever day was chosen, and answers like the server does. */
function offerGame(server: FakeServer, body: string): Response {
  const offer = newGameSchema.parse(JSON.parse(body));
  const game = calendarEventSchema.parse({
    id: 'mine',
    kind: 'game',
    date: today,
    time: offer.time,
    endsAt: '2026-11-02T19:00:00.000Z',
    title: 'Singles game',
    court: offer.court,
    confirmed: false,
    canLeave: false,
    players: [],
    spotsOpen: 1,
  });
  server.events = [...server.events, game];
  const posted = openGameSchema.parse({
    id: 'mine',
    hostName: 'You',
    hostInitials: 'You',
    rating: offer.rating,
    format: offer.format,
    day: offer.day,
    time: offer.time,
    court: offer.court,
    district: 'Kazimierz',
    spotsOpen: 1,
    isMine: true,
    isJoined: false,
    joinedBy: [],
  });
  return Response.json(posted, { status: 201 });
}

/** Stands in for the API: keeps the calendar in memory, and a post, a join or a leave changes it. */
function installFakeApi(server: FakeServer): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    if (pathname === '/api/games' && init?.method === 'POST') {
      return server.answerOffer?.() ?? offerGame(server, String(init.body));
    }
    const id = /^\/api\/games\/(.+)\/participation$/.exec(pathname)?.[1];
    if (id === undefined) return Response.json(server.events);
    if (server.answerParticipation !== undefined) return server.answerParticipation();

    const joined = init?.method === 'PUT';
    const change = joined ? joinedGame : openGame;
    server.events = server.events.map((event) => (event.id === id ? change(event) : event));
    return Response.json({ id, isJoined: joined, spotsOpen: joined ? 0 : 1, joinedBy: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The joins and leaves that were sent, as "PUT /api/games/o1/participation". */
function participationRequests(fetchMock: ReturnType<typeof vi.fn>): readonly string[] {
  return fetchMock.mock.calls
    .map(([input, init]) => `${init?.method ?? 'GET'} ${String(input)}`)
    .filter((request) => request.endsWith('/participation'));
}

function problem(kind: 'conflict' | 'server', message?: string): Response {
  return Response.json({ kind, message, requestId: 'abcdef1234' }, errorPolicy[kind]);
}

function renderCalendar(
  initialDay?: IsoDate,
  shown: readonly CalendarEvent[] = events,
  client: QueryClient = createTestQueryClient(),
): ReturnType<typeof userEvent.setup> {
  const { from, to } = visibleRange(
    today,
    initialDay === undefined ? 0 : weekOffsetFor(today, initialDay),
  );
  client.setQueryData(calendarQueries.range(from, to).queryKey, shown);
  if (client.getQueryData(noteQueries.list().queryKey) === undefined) {
    client.setQueryData(noteQueries.list().queryKey, []);
  }
  client.setQueryData(conversationQueries.list().queryKey, []);
  renderWithQuery(
    <TestRealtime>
      <InboxProvider viewer={{ id: person(9, 'Me').id, timezone: 'Europe/Warsaw' }}>
        <MonthCalendar
          todayIso={today}
          timeZone="Europe/Warsaw"
          initialDay={initialDay}
          courts={courts}
          viewerRating={ntrpRatingSchema.parse(3.5)}
        />
      </InboxProvider>
    </TestRealtime>,
    client,
  );
  return userEvent.setup();
}

function block(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function day(name: RegExp) {
  return screen.getByRole('radio', { name });
}

describe('MonthCalendar', () => {
  describe('the month', () => {
    it('shows five weeks starting on the Monday of this week', () => {
      renderCalendar();

      expect(screen.getByRole('heading', { name: '2 Nov – 6 Dec 2026' })).toBeInTheDocument();
      expect(
        within(screen.getByRole('radiogroup', { name: 'Day' })).getAllByRole('radio'),
      ).toHaveLength(35);
    });

    it('names each day with its events so the colour bars on phones are not the only signal', () => {
      renderCalendar();

      expect(day(/^Mon, 2 Nov, today/)).toHaveAccessibleName(
        'Mon, 2 Nov, today: 19:00 Piotr W.; open game at 20:00',
      );
      expect(day(/^Wed, 11 Nov/)).toHaveAccessibleName(
        'Wed, 11 Nov: 18:00 Singles game, waiting for players',
      );
      expect(day(/^Sun, 15 Nov/)).toHaveAccessibleName(
        'Sun, 15 Nov: tournament Kraków Autumn Open',
      );
    });

    it('selects today first', () => {
      renderCalendar();

      expect(day(/^Mon, 2 Nov/)).toBeChecked();
    });

    it('moves by a week and back to today', async () => {
      const user = renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Next week' }));
      expect(screen.getByRole('heading', { name: '9 Nov – 13 Dec 2026' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Previous week' }));
      await user.click(screen.getByRole('button', { name: 'Previous week' }));
      expect(screen.getByRole('heading', { name: '26 Oct – 29 Nov 2026' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Today' }));
      expect(screen.getByRole('heading', { name: '2 Nov – 6 Dec 2026' })).toBeInTheDocument();
    });
  });

  describe('opening on a given day', () => {
    it('selects the day it was opened with and shows its details', () => {
      renderCalendar(isoDateSchema.parse('2026-11-11'));

      expect(day(/^Wed, 11 Nov/)).toBeChecked();
      const panel = screen.getByRole('region', { name: 'Selected day' });
      expect(within(panel).getByRole('heading', { name: 'Wed, 11 Nov' })).toBeInTheDocument();
    });

    it('moves to the weeks that hold a day beyond the five shown', () => {
      renderCalendar(isoDateSchema.parse('2027-01-20'));

      expect(day(/^Wed, 20 Jan/)).toBeChecked();
    });
  });

  describe('the selected day', () => {
    it('starts with today: your games and open games', () => {
      renderCalendar();

      const panel = screen.getByRole('region', { name: 'Selected day' });
      expect(within(panel).getByRole('heading', { name: 'Mon, 2 Nov' })).toBeInTheDocument();
      expect(within(panel).getByText('Today')).toBeInTheDocument();
      expect(within(panel).getByText('1 game · 1 open game')).toBeInTheDocument();
      expect(within(panel).getByText('19:00–20:30 · vs Piotr W.')).toBeInTheDocument();
      expect(within(panel).getByText('Confirmed')).toBeInTheDocument();
    });

    it('switches to another day on click', async () => {
      const user = renderCalendar();

      await user.click(day(/^Wed, 11 Nov/));

      const panel = screen.getByRole('region', { name: 'Selected day' });
      expect(within(panel).getByRole('heading', { name: 'Wed, 11 Nov' })).toBeInTheDocument();
      expect(
        within(panel).getByText('Nobody has joined yet', { exact: false }),
      ).toBeInTheDocument();
    });

    it('says so when you have no games', async () => {
      const user = renderCalendar();

      await user.click(day(/^Tue, 3 Nov/));

      const panel = screen.getByRole('region', { name: 'Selected day' });
      expect(within(panel).getByText('No games this day.')).toBeInTheDocument();
    });

    it('lists the next tournaments from the selected day, and only when there are any', async () => {
      const user = renderCalendar();

      expect(within(block('Next tournaments')).getByText('Kraków Autumn Open')).toBeInTheDocument();

      await user.click(day(/^Mon, 16 Nov/));
      expect(screen.queryByRole('region', { name: 'Next tournaments' })).not.toBeInTheDocument();
    });

    it('shows the note of each day and marks the days that have one', async () => {
      const client = createTestQueryClient();
      const notes: readonly Note[] = [{ date: today, text: 'Restring racket' }];
      client.setQueryData(noteQueries.list().queryKey, notes);
      const user = renderCalendar(undefined, events, client);

      expect(day(/^Mon, 2 Nov/)).toHaveAccessibleName(expect.stringContaining('note'));
      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('Restring racket');

      await user.click(day(/^Tue, 3 Nov/));

      expect(day(/^Tue, 3 Nov/)).not.toHaveAccessibleName(expect.stringContaining('note'));
      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('');
    });

    it('marks a day once its note is saved, not while it is only typed', async () => {
      const user = renderCalendar();
      respondWith(() => Response.json({ date: today, text: 'Restring racket' }));

      await user.type(screen.getByRole('textbox', { name: 'My note' }), 'Restring racket');
      expect(day(/^Mon, 2 Nov/)).not.toHaveAccessibleName(expect.stringContaining('note'));

      await user.click(screen.getByRole('button', { name: 'Save note' }));

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(day(/^Mon, 2 Nov/)).toHaveAccessibleName(expect.stringContaining('note'));
    });

    it('keeps text you have not saved when you look at another day', async () => {
      const user = renderCalendar();
      await user.type(screen.getByRole('textbox', { name: 'My note' }), 'Restring racket');

      await user.click(day(/^Tue, 3 Nov/));
      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('');
      await user.click(day(/^Mon, 2 Nov/));

      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('Restring racket');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
    });

    it('links "I\'m free this day" to the offer form on the players page', () => {
      renderCalendar();

      expect(screen.getByRole('link', { name: "I'm free this day" })).toHaveAttribute(
        'href',
        '/players?offer=1',
      );
    });
  });

  describe('the players in your games', () => {
    const myDoubles = calendarEventSchema.parse({
      id: 'd1',
      kind: 'game',
      date: today,
      time: '18:00',
      endsAt: '2026-11-02T18:30:00.000Z',
      title: 'Doubles game',
      court: 'Park Jordana',
      confirmed: true,
      canLeave: false,
      players: [person(3, 'Ana K.'), person(4, 'Ben L.')],
      spotsOpen: 1,
    });

    it('lists who joined your open game and how many can still join', () => {
      renderCalendar(undefined, [myDoubles]);

      const games = within(block('Your games'));
      expect(games.getByText('18:00–19:30 · Doubles game')).toBeInTheDocument();
      expect(games.getByText('1 spot open', { exact: false })).toBeInTheDocument();
      const players = games.getByRole('list', { name: 'Players in the 18:00 game' });
      expect(
        within(players)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual([expect.stringContaining('Ana K.'), expect.stringContaining('Ben L.')]);
    });

    it('opens the chat with a player from the game', async () => {
      const user = renderCalendar(undefined, [myDoubles]);

      await user.click(screen.getByRole('button', { name: 'Message Ben L.' }));

      const inbox = await screen.findByRole('dialog', { name: 'Messages' });
      expect(within(inbox).getByRole('heading', { name: 'Ben L.' })).toBeInTheDocument();
    });

    it('offers a message to the other player in a game agreed in a chat', () => {
      renderCalendar();

      expect(
        within(block('Your games')).getByRole('button', { name: 'Message Piotr W.' }),
      ).toBeEnabled();
    });

    it('says before you join that the host gets a message', () => {
      renderCalendar();

      expect(block('Open games this day')).toHaveTextContent(
        'The host gets a message when you join.',
      );
    });
  });

  describe('joining an open game', () => {
    it('saves the join on the server and moves the game to your games', async () => {
      const fetchMock = installFakeApi({ events });
      const user = renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Join' }));

      expect(await screen.findByText('You joined the game at Park Jordana.')).toBeInTheDocument();
      expect(participationRequests(fetchMock)).toEqual(['PUT /api/games/o1/participation']);
      expect(within(block('Your games')).getByText('20:00–21:30 · Kuba S.')).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Open games this day' })).not.toBeInTheDocument();
    });

    it('lets you leave a game you joined, which opens it again', async () => {
      const fetchMock = installFakeApi({ events: events.map(joinedGame) });
      const user = renderCalendar(undefined, events.map(joinedGame));

      await user.click(screen.getByRole('button', { name: 'Leave' }));

      expect(await screen.findByText('You left the game at Park Jordana.')).toBeInTheDocument();
      expect(participationRequests(fetchMock)).toEqual(['DELETE /api/games/o1/participation']);
      expect(within(block('Your games')).queryByText(/Kuba S\./)).not.toBeInTheDocument();
      expect(
        within(block('Open games this day')).getByRole('button', { name: 'Join' }),
      ).toBeEnabled();
    });

    it('offers no "Leave" when the server says you cannot leave', () => {
      renderCalendar();

      expect(within(block('Your games')).getByText(/vs Piotr W\./)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Leave' })).not.toBeInTheDocument();
    });

    it('sends one request when you press twice, and shows that it is working', async () => {
      const answer = Promise.withResolvers<Response>();
      const fetchMock = installFakeApi({ events, answerParticipation: () => answer.promise });
      const user = renderCalendar();

      await user.dblClick(screen.getByRole('button', { name: 'Join' }));
      await user.click(screen.getByRole('button', { name: /Joining…/ }));

      expect(participationRequests(fetchMock)).toHaveLength(1);

      answer.resolve(problem('server'));
      expect(await screen.findByRole('button', { name: 'Join' })).toBeEnabled();
      expect(participationRequests(fetchMock)).toHaveLength(1);
    });

    it('says why a join failed, also once the full game has left the calendar', async () => {
      installFakeApi({
        events: events.filter((event) => event.id !== 'o1'),
        answerParticipation: async () => problem('conflict', 'This game is full.'),
      });
      const user = renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Join' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /^You did not join the game\. This game is full\.$/,
      );
      await waitFor(() =>
        expect(
          screen.queryByRole('region', { name: 'Open games this day' }),
        ).not.toBeInTheDocument(),
      );
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(within(block('Your games')).queryByText(/Kuba S\./)).not.toBeInTheDocument();
    });

    it('keeps the game open and shows a reference when the server fails', async () => {
      installFakeApi({ events, answerParticipation: async () => problem('server') });
      const user = renderCalendar();

      await user.click(screen.getByRole('button', { name: 'Join' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(`You did not join the game. ${errorPolicy.server.message}`);
      expect(alert).toHaveTextContent('Reference: abcdef12');
      expect(screen.getByRole('button', { name: 'Join' })).toBeEnabled();
    });

    it('drops the error when you choose another day', async () => {
      installFakeApi({ events, answerParticipation: async () => problem('server') });
      const user = renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Join' }));
      await screen.findByRole('alert');

      await user.click(day(/^Tue, 3 Nov/));

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('leaves the open games list unloaded, so the Players page still fetches it', async () => {
      installFakeApi({ events });
      const client = createTestQueryClient();
      const user = renderCalendar(undefined, events, client);

      await user.click(screen.getByRole('button', { name: 'Join' }));
      await screen.findByText('You joined the game at Park Jordana.');

      expect(client.getQueryData(openGameQueries.list().queryKey)).toBeUndefined();
    });
  });

  describe('loading the games', () => {
    it('keeps the weeks already shown and offers a retry when the next weeks fail to load', async () => {
      const user = renderCalendar();
      respondWith(() => new Response(JSON.stringify({ kind: 'server' }), { status: 500 }));

      await user.click(screen.getByRole('button', { name: 'Next week' }));

      expect(
        await screen.findByText("We couldn't refresh your games. These may be out of date."),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(day(/^Wed, 11 Nov/)).toHaveAccessibleName(/18:00 Singles game/);
    });

    it('loads the games again when you press "Try again"', async () => {
      const user = renderCalendar();
      respondWith(() => new Response(JSON.stringify({ kind: 'server' }), { status: 500 }));
      await user.click(screen.getByRole('button', { name: 'Next week' }));
      await user.click(await screen.findByRole('button', { name: 'Try again' }));
      respondWith(() => new Response(JSON.stringify(events)));

      await user.click(screen.getByRole('button', { name: 'Try again' }));

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument(),
      );
    });
  });

  describe('offering a game', () => {
    const offerForm = { name: 'Offer myself as a player' };

    it('opens the form over the calendar when the address asks for it, such as from the header', async () => {
      const user = renderCalendar();
      await user.click(day(/^Tue, 3 Nov/));

      act(() => navigation.setUrl('/calendar?offer=1'));
      expect(screen.getByRole('dialog', offerForm)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(navigation.current()).toBe('/calendar');
      expect(day(/^Tue, 3 Nov/)).toBeChecked();
    });

    it('keeps the day in the address when the form closes', async () => {
      navigation.setUrl('/calendar?day=2026-11-11&offer=1');
      const user = renderCalendar(isoDateSchema.parse('2026-11-11'));

      await user.click(screen.getByRole('button', { name: 'Close' }));

      expect(navigation.current()).toBe('/calendar?day=2026-11-11');
    });

    it('stays on the calendar after posting and shows the new game', async () => {
      navigation.setUrl('/calendar?offer=1');
      installFakeApi({ events });
      const client = createTestQueryClient();
      const user = renderCalendar(undefined, events, client);

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(
        await screen.findByText('Your game at Kazimierz Clay Club is now visible to players.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(navigation.current()).toBe('/calendar');
      expect(await within(block('Your games')).findByText(/18:30–/)).toBeInTheDocument();
      // One game must not pass for the whole list on the players page.
      expect(client.getQueryData(openGameQueries.list().queryKey)).toBeUndefined();
    });

    it('keeps the form and the note when the game was not posted', async () => {
      navigation.setUrl('/calendar?offer=1');
      installFakeApi({ events, answerOffer: async () => problem('server') });
      const user = renderCalendar();
      await user.type(screen.getByRole('textbox', { name: 'Note' }), 'New balls');

      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(errorPolicy.server.message);
      expect(screen.getByRole('dialog', offerForm)).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('New balls');
    });
  });
});
