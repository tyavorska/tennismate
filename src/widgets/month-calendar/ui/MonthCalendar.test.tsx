import type { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  conversationQueries,
  conversationSchema,
  type Conversation,
} from '@/entities/conversation';
import { calendarQueries, gamePlayerSchema, type GamePlayer } from '@/entities/game';
import { noteQueries, type Note } from '@/entities/note';
import { newGameSchema, ntrpRatingSchema, openGameQueries } from '@/entities/player';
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
    canCancel: false,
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
    canCancel: true,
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

// A doubles game the viewer hosts, which two others have joined.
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
  canCancel: true,
  players: [person(3, 'Ana K.'), person(4, 'Ben L.')],
  spotsOpen: 1,
});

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
  conversations?: () => readonly Conversation[];
  answerParticipation?: () => Promise<Response>;
  answerCancel?: () => Promise<Response>;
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
    canCancel: false,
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
  server.events = [
    ...server.events,
    calendarEventSchema.parse({
      id: 'mine',
      kind: 'game',
      date: today,
      time: offer.time,
      endsAt: '2026-11-02T19:00:00.000Z',
      title: 'Singles game',
      court: offer.court,
      confirmed: false,
      canLeave: false,
      canCancel: true,
      players: [],
      spotsOpen: 1,
    }),
  ];
  const posted = {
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
  };
  return Response.json(posted, { status: 201 });
}

/** Stands in for the API: keeps the calendar in memory, and a post, join, leave or cancel changes it. */
function installFakeApi(server: FakeServer): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    if (pathname === '/api/games' && init?.method === 'POST') {
      return server.answerOffer?.() ?? offerGame(server, String(init.body));
    }
    const cancelledId = /^\/api\/games\/([^/]+)$/.exec(pathname)?.[1];
    if (cancelledId !== undefined && init?.method === 'DELETE') {
      if (server.answerCancel !== undefined) return server.answerCancel();
      server.events = server.events.filter((event) => event.id !== cancelledId);
      return new Response(null, { status: 204 });
    }
    const id = /^\/api\/games\/(.+)\/participation$/.exec(pathname)?.[1];
    if (pathname === '/api/conversations') return Response.json(server.conversations?.() ?? []);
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

function cancelRequests(fetchMock: ReturnType<typeof vi.fn>): readonly string[] {
  return fetchMock.mock.calls
    .filter(
      ([input, init]) => init?.method === 'DELETE' && !String(input).endsWith('/participation'),
    )
    .map(([input]) => String(input));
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
  if (client.getQueryData(conversationQueries.list().queryKey) === undefined) {
    client.setQueryData(conversationQueries.list().queryKey, []);
  }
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
      expect(screen.getByRole('button', { name: 'My note Restring racket' })).toBeInTheDocument();

      await user.click(day(/^Tue, 3 Nov/));

      expect(day(/^Tue, 3 Nov/)).not.toHaveAccessibleName(expect.stringContaining('note'));
      expect(screen.getByRole('button', { name: 'Add a note' })).toBeInTheDocument();
    });

    it('marks a day once its note is saved, not while it is only typed', async () => {
      const user = renderCalendar();
      respondWith(() => Response.json({ date: today, text: 'Restring racket' }));

      await user.click(screen.getByRole('button', { name: 'Add a note' }));
      await user.type(screen.getByRole('textbox', { name: 'My note' }), 'Restring racket');
      expect(day(/^Mon, 2 Nov/)).not.toHaveAccessibleName(expect.stringContaining('note'));

      await user.click(screen.getByRole('button', { name: 'Save note' }));

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(day(/^Mon, 2 Nov/)).toHaveAccessibleName(expect.stringContaining('note'));
    });

    it('keeps text you have not saved when you look at another day', async () => {
      const user = renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Add a note' }));
      await user.type(screen.getByRole('textbox', { name: 'My note' }), 'Restring racket');

      await user.click(day(/^Tue, 3 Nov/));
      expect(screen.queryByRole('textbox', { name: 'My note' })).not.toBeInTheDocument();
      await user.click(day(/^Mon, 2 Nov/));

      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('Restring racket');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
    });
  });

  describe('the players in your games', () => {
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

    describe('the game at the top of the chat', () => {
      const ben = person(4, 'Ben L.');
      const kuba = person(2, 'Kuba S.');

      function conversationWith(partner: GamePlayer, plan?: Conversation['plan']): Conversation {
        const id = '00000000-0000-4000-8000-0000000000c1';
        return conversationSchema.parse({
          id,
          partner,
          plan,
          lastMessage: {
            id: '00000000-0000-4000-8000-0000000000a1',
            conversationId: id,
            senderId: partner.id,
            clientMessageId: '00000000-0000-4000-8000-0000000000b1',
            text: 'Hi',
            sentAt: '2026-11-01T10:00:00.000Z',
          },
          unreadCount: 0,
        });
      }

      function clientWith(conversation: Conversation): QueryClient {
        const client = createTestQueryClient();
        client.setQueryData(conversationQueries.list().queryKey, [conversation]);
        client.setQueryData(conversationQueries.messages(conversation.id).queryKey, [
          conversation.lastMessage,
        ]);
        return client;
      }

      async function openChat(user: ReturnType<typeof userEvent.setup>, name: string) {
        await user.click(await screen.findByRole('button', { name: `Message ${name}` }));
        return within(await screen.findByRole('dialog', { name: 'Messages' }));
      }

      beforeEach(() =>
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-02T11:00:00.000Z') }),
      );
      afterEach(() => vi.useRealTimers());

      it('is the game you wrote from, before the first message', async () => {
        const chat = await openChat(renderCalendar(undefined, [myDoubles]), 'Ben L.');

        expect(chat.getByText('Mon 2 Nov · 18:00–19:30 · Park Jordana')).toBeInTheDocument();
        expect(chat.queryByText('No game agreed yet')).not.toBeInTheDocument();
      });

      it('is not a game that has already started', async () => {
        vi.setSystemTime(new Date('2026-11-02T17:00:00.000Z'));

        const chat = await openChat(renderCalendar(undefined, [myDoubles]), 'Ben L.');

        expect(chat.getByText('No game agreed yet')).toBeInTheDocument();
      });

      it('is loaded again after you join, when you already have a conversation', async () => {
        const server: FakeServer = { events };
        const plan = {
          court: 'Park Jordana',
          date: '2026-11-02',
          time: '20:00',
          endsAt: '2026-11-02T20:30:00.000Z',
        };
        server.conversations = () => {
          const hasJoined = server.events.some(({ id, kind }) => id === 'o1' && kind === 'game');
          return [conversationWith(kuba, hasJoined ? plan : undefined)];
        };
        installFakeApi(server);
        const user = renderCalendar(undefined, events, clientWith(conversationWith(kuba)));
        await user.click(screen.getByRole('button', { name: 'Join' }));

        const chat = await openChat(user, 'Kuba S.');

        expect(await chat.findByText('Mon 2 Nov · 20:00–21:30 · Park Jordana')).toBeInTheDocument();
      });

      it('is what the conversation says, not an older answer from the calendar', async () => {
        const client = clientWith(conversationWith(ben));

        const chat = await openChat(renderCalendar(undefined, [myDoubles], client), 'Ben L.');

        expect(chat.getByText('No game agreed yet')).toBeInTheDocument();
      });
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

    it('does not start a list of open games that was never loaded', async () => {
      installFakeApi({ events });
      const client = createTestQueryClient();
      const user = renderCalendar(undefined, events, client);

      await user.click(screen.getByRole('button', { name: 'Join' }));
      await screen.findByText('You joined the game at Park Jordana.');

      expect(client.getQueryData(openGameQueries.list().queryKey)).toBeUndefined();
    });
  });

  describe('offering a game', () => {
    const offerForm = { name: 'Offer myself as a player' };

    it('opens the form from the header link and keeps the chosen day and the unsaved note', async () => {
      const user = renderCalendar();
      await user.click(day(/^Tue, 3 Nov/));
      await user.click(screen.getByRole('button', { name: 'Add a note' }));
      await user.type(screen.getByRole('textbox', { name: 'My note' }), 'Restring racket');

      act(() => navigation.setUrl('/calendar?offer=1'));
      expect(screen.getByRole('dialog', offerForm)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close' }));

      expect(navigation.current()).toBe('/calendar');
      expect(day(/^Tue, 3 Nov/)).toBeChecked();
      expect(screen.getByRole('textbox', { name: 'My note' })).toHaveValue('Restring racket');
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
      expect(await within(block('Your games')).findByText(/· Singles game/)).toBeInTheDocument();
      expect(client.getQueryData(openGameQueries.list().queryKey)).toBeUndefined();
    });

    it('announces a second game at the same court too', async () => {
      const posted = 'Your game at Kazimierz Clay Club is now visible to players.';
      navigation.setUrl('/calendar?offer=1');
      installFakeApi({ events });
      const user = renderCalendar();
      await user.click(screen.getByRole('button', { name: 'Post my game' }));
      await screen.findByText(posted);

      act(() => navigation.setUrl('/calendar?offer=1'));
      expect(screen.queryByText(posted)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Post my game' }));

      expect(await screen.findByText(posted)).toBeInTheDocument();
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

  describe('cancelling a game you host', () => {
    const hostedDay = isoDateSchema.parse('2026-11-11');
    const confirmation = { name: 'Cancel this game?' };

    it('removes a game nobody joined at once, says so and moves focus to your games', async () => {
      const fetchMock = installFakeApi({ events });
      const user = renderCalendar(hostedDay);

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));

      expect(
        await screen.findByText('You cancelled the game at Park Jordana.'),
      ).toBeInTheDocument();
      expect(cancelRequests(fetchMock)).toEqual(['/api/games/g2']);
      expect(within(block('Your games')).getByText('No games this day.')).toBeInTheDocument();
      expect(day(/^Wed, 11 Nov/)).toHaveAccessibleName('Wed, 11 Nov');
      expect(block('Your games')).toHaveFocus();
    });

    it('asks first when others joined, names them, and keeps the game when you change your mind', async () => {
      const fetchMock = installFakeApi({ events: [myDoubles] });
      const user = renderCalendar(undefined, [myDoubles]);

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));

      const dialog = screen.getByRole('dialog', confirmation);
      expect(dialog).toHaveTextContent('Ana K. and Ben L. joined your game at Park Jordana.');
      await user.click(within(dialog).getByRole('button', { name: 'Keep game' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(cancelRequests(fetchMock)).toEqual([]);
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Cancel game' })).toHaveFocus(),
      );
    });

    it('cancels a game others joined once you confirm', async () => {
      const fetchMock = installFakeApi({ events: [myDoubles] });
      const user = renderCalendar(undefined, [myDoubles]);

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      const dialog = screen.getByRole('dialog', confirmation);
      await user.click(within(dialog).getByRole('button', { name: 'Cancel game' }));

      expect(
        await screen.findByText('You cancelled the game at Park Jordana.'),
      ).toBeInTheDocument();
      expect(cancelRequests(fetchMock)).toEqual(['/api/games/d1']);
      expect(within(block('Your games')).getByText('No games this day.')).toBeInTheDocument();
      await waitFor(() => expect(block('Your games')).toHaveFocus());
    });

    it('offers no "Cancel game" when the server says you cannot cancel', () => {
      renderCalendar();

      expect(within(block('Your games')).getByText(/vs Piotr W\./)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Cancel game' })).not.toBeInTheDocument();
    });

    it('sends one request when you press twice, and shows that it is working', async () => {
      const answer = Promise.withResolvers<Response>();
      const fetchMock = installFakeApi({ events, answerCancel: () => answer.promise });
      const user = renderCalendar(hostedDay);

      await user.dblClick(screen.getByRole('button', { name: 'Cancel game' }));
      await user.click(screen.getByRole('button', { name: /Cancelling…/ }));

      expect(cancelRequests(fetchMock)).toHaveLength(1);

      answer.resolve(problem('server'));
      expect(await screen.findByRole('button', { name: 'Cancel game' })).toBeEnabled();
      expect(cancelRequests(fetchMock)).toHaveLength(1);
    });

    it('keeps the game and shows a reference when the server fails', async () => {
      installFakeApi({ events, answerCancel: async () => problem('server') });
      const user = renderCalendar(hostedDay);

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(`Your game was not cancelled. ${errorPolicy.server.message}`);
      expect(alert).toHaveTextContent('Reference: abcdef12');
      expect(within(block('Your games')).getByText(/· Singles game/)).toBeInTheDocument();
    });

    it('drops the error of a failed cancel when the next try works', async () => {
      const server: FakeServer = { events, answerCancel: async () => problem('server') };
      installFakeApi(server);
      const user = renderCalendar(hostedDay);
      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      await screen.findByRole('alert');

      server.answerCancel = undefined;
      await user.click(screen.getByRole('button', { name: 'Cancel game' }));

      await screen.findByText('You cancelled the game at Park Jordana.');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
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
});
