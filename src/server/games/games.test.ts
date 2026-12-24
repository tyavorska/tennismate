// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ntrpRatingSchema, newGameSchema, type NewGame, type OpenGame } from '@/entities/player';
import type { User } from '@/entities/user';
import { createPlayer } from '../testing/players';
import { DomainError } from '../http';
import {
  createGame,
  deleteGame,
  joinGame,
  leaveGame,
  listCalendarEvents,
  listOpenGames,
} from './games';
import { isoDateSchema } from '@/shared/lib';

// Monday 2 Nov 2026, noon in Kraków.
const now = new Date('2026-11-02T11:00:00.000Z');
// `offer()` is a game on Tuesday at 18:30 in Kraków, so this is ten minutes in.
const afterTheGameStarted = new Date('2026-11-03T17:40:00.000Z');

const from = isoDateSchema.parse('2026-11-02');
const to = isoDateSchema.parse('2026-11-30');

function offer(overrides: Partial<NewGame> = {}): NewGame {
  return newGameSchema.parse({
    day: 'Tomorrow',
    time: '18:30',
    durationMinutes: 90,
    format: 'singles',
    rating: ntrpRatingSchema.parse(3.5),
    court: 'Park Jordana',
    lookingFor: 'nearLevel',
    note: '',
    ...overrides,
  });
}

async function signUp(email: string) {
  return createPlayer(email);
}

function expectDomainError(work: () => void, kind: string): void {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect(error instanceof DomainError && error.kind).toBe(kind);
    return;
  }
  throw new Error('Expected a DomainError');
}

describe('createGame', () => {
  it("stores the game on the date the day means and returns it as the host's own", async () => {
    const host = await signUp('host1@example.com');

    const game = createGame(host, offer({ day: 'Sat', time: '09:00' }), now);

    expect(game).toMatchObject({
      hostName: 'You',
      isMine: true,
      isJoined: false,
      day: 'Sat',
      time: '09:00',
      court: 'Park Jordana',
      district: 'Krowodrza',
      spotsOpen: 1,
    });
  });

  it('gives a doubles game three open spots', async () => {
    const host = await signUp('host2@example.com');

    expect(createGame(host, offer({ format: 'doubles' }), now).spotsOpen).toBe(3);
  });

  it('refuses a second game at a time the host already plays, and names the first', async () => {
    const host = await signUp('host21@example.com');
    createGame(host, offer(), now);

    expect(() => createGame(host, offer({ time: '19:00', format: 'doubles' }), now)).toThrow(
      'You already have a game then: Tue 3 Nov · 18:30–20:00 at Park Jordana.',
    );
    expect(listOpenGames(host, now).filter((game) => game.isMine)).toHaveLength(1);
  });

  it('lets the host post games that follow each other', async () => {
    const host = await signUp('host22@example.com');
    createGame(host, offer({ time: '17:30', durationMinutes: 60 }), now);

    expect(createGame(host, offer({ time: '18:30' }), now).isMine).toBe(true);
  });

  it('rejects a time that has already passed today', async () => {
    const host = await signUp('host3@example.com');

    expectDomainError(
      () => createGame(host, offer({ day: 'Today', time: '07:00' }), now),
      'validation',
    );
  });

  it('rejects a court that does not exist', async () => {
    const host = await signUp('host4@example.com');

    expectDomainError(
      () => createGame(host, offer({ court: 'Nowhere Courts' }), now),
      'validation',
    );
  });
});

describe('listOpenGames', () => {
  it("shows other players' games with the host name and leaves out games already played", async () => {
    const host = await signUp('host5@example.com');
    const viewer = await signUp('viewer5@example.com');
    createGame(host, offer({ time: '19:00' }), now);

    const games = listOpenGames(viewer, now);

    const seen = games.find((game) => game.time === '19:00');
    expect(seen).toMatchObject({ isMine: false, isJoined: false, hostName: 'Host5' });
    expect(
      listOpenGames(viewer, new Date('2026-11-04T00:00:00.000Z')).find(
        (game) => game.id === seen?.id,
      ),
    ).toBe(undefined);
  });
});

describe('joinGame', () => {
  it('takes a spot, and joining again changes nothing', async () => {
    const host = await signUp('host6@example.com');
    const player = await signUp('player6@example.com');
    const { id } = createGame(host, offer({ format: 'doubles' }), now);

    expect(joinGame(player, id, now)).toMatchObject({ isJoined: true, spotsOpen: 2 });
    expect(joinGame(player, id, now)).toMatchObject({ isJoined: true, spotsOpen: 2 });
  });

  it('gives the last spot to one player and tells the next the game is full', async () => {
    const host = await signUp('host7@example.com');
    const first = await signUp('first7@example.com');
    const second = await signUp('second7@example.com');
    const { id } = createGame(host, offer(), now);

    joinGame(first, id, now);

    expectDomainError(() => joinGame(second, id, now), 'conflict');
  });

  it('does not let the host join their own game', async () => {
    const host = await signUp('host8@example.com');
    const { id } = createGame(host, offer(), now);

    expectDomainError(() => joinGame(host, id, now), 'conflict');
  });

  it('frees the spot when the player leaves', async () => {
    const host = await signUp('host9@example.com');
    const player = await signUp('player9@example.com');
    const { id } = createGame(host, offer(), now);
    joinGame(player, id, now);

    expect(leaveGame(player, id, now)).toMatchObject({ isJoined: false, spotsOpen: 1 });
  });

  it('joins and leaves a game on a day the finder has no name for', async () => {
    const host = await signUp('host17@example.com');
    const player = await signUp('player17@example.com');
    const twoWeeksLater = new Date('2026-11-16T11:00:00.000Z');
    const { id } = createGame(host, offer(), twoWeeksLater);

    expect(joinGame(player, id, now)).toEqual({ id, isJoined: true, spotsOpen: 0, joinedBy: [] });
    expect(leaveGame(player, id, now)).toEqual({
      id,
      isJoined: false,
      spotsOpen: 1,
      joinedBy: [],
    });
  });

  it('refuses to leave a game that has started, and keeps the player in it', async () => {
    const host = await signUp('host19@example.com');
    const player = await signUp('player19@example.com');
    const { id } = createGame(host, offer(), now);
    joinGame(player, id, now);

    expectDomainError(() => leaveGame(player, id, afterTheGameStarted), 'conflict');
    expect(joinGame(player, id, now)).toMatchObject({ isJoined: true, spotsOpen: 0 });
  });

  it('answers not found for a game that does not exist', async () => {
    const player = await signUp('player10@example.com');

    expectDomainError(
      () => joinGame(player, '00000000-0000-4000-8000-00000000ffff', now),
      'notFound',
    );
  });
});

describe('deleteGame', () => {
  it('lets the host remove the game', async () => {
    const host = await signUp('host11@example.com');
    const { id } = createGame(host, offer(), now);

    deleteGame(host, id, now);

    expectDomainError(() => deleteGame(host, id, now), 'notFound');
  });

  it('refuses anyone else', async () => {
    const host = await signUp('host12@example.com');
    const other = await signUp('other12@example.com');
    const { id } = createGame(host, offer(), now);

    expectDomainError(() => deleteGame(other, id, now), 'forbidden');
  });

  it('refuses once the game has started, so a played game stays in the calendars', async () => {
    const host = await signUp('host24@example.com');
    const { id } = createGame(host, offer(), now);

    expectDomainError(() => deleteGame(host, id, afterTheGameStarted), 'conflict');
  });

  it('cancels a game others joined: it leaves every list and nobody can join it any more', async () => {
    const host = await signUp('host25@example.com');
    const player = await signUp('player25@example.com');
    const late = await signUp('late25@example.com');
    const { id } = createGame(host, offer({ format: 'doubles' }), now);
    joinGame(player, id, now);

    deleteGame(host, id, now);

    for (const user of [host, player, late]) {
      expect(listOpenGames(user, now).some((game) => game.id === id)).toBe(false);
      expect(listCalendarEvents(user, from, to, now).some((event) => event.id === id)).toBe(false);
    }
    expectDomainError(() => joinGame(late, id, now), 'notFound');
    expectDomainError(() => leaveGame(player, id, now), 'notFound');
  });
});

describe('who is in a game', () => {
  async function doublesWithTwo(tag: string) {
    const host = await signUp(`host.${tag}@example.com`);
    const ana = await signUp(`ana.${tag}@example.com`);
    const ben = await signUp(`ben.${tag}@example.com`);
    const { id } = createGame(host, offer({ format: 'doubles' }), now);
    joinGame(ana, id, now);
    joinGame(ben, id, new Date(now.getTime() + 1000));
    return { host, ana, ben, id };
  }

  function cardOf(user: User, id: string): OpenGame | undefined {
    return listOpenGames(user, now).find((game) => game.id === id);
  }

  it('names the players who joined to the host and to each other', async () => {
    const { host, ana, ben, id } = await doublesWithTwo('names');

    expect(cardOf(host, id)?.joinedBy).toEqual(['Ana Names', 'Ben Names']);
    expect(cardOf(ana, id)?.joinedBy).toEqual(['Ben Names']);
    expect(joinGame(ben, id, now).joinedBy).toEqual(['Ana Names']);
  });

  it('names nobody to a player who is not in the game, also after leaving it', async () => {
    const { ana, id } = await doublesWithTwo('strangers');
    const stranger = await signUp('stranger.strangers@example.com');

    expect(cardOf(stranger, id)).toMatchObject({ spotsOpen: 1, joinedBy: [] });
    expect(JSON.stringify(listCalendarEvents(stranger, from, to, now))).not.toContain(
      'Ana Strangers',
    );
    expect(leaveGame(ana, id, now).joinedBy).toEqual([]);
  });

  it('gives the calendar everyone else in the game, the host first, without emails', async () => {
    const { host, ana, ben, id } = await doublesWithTwo('calendar');
    const event = listCalendarEvents(ben, from, to, now).find((game) => game.id === id);

    expect(event).toMatchObject({
      spotsOpen: 1,
      players: [
        { id: host.id, name: 'Host Calendar', subtitle: 'NTRP 3.0 · Stare Miasto' },
        { id: ana.id, name: 'Ana Calendar' },
      ],
    });
    expect(JSON.stringify(event)).not.toContain('@');
  });
});

describe('listCalendarEvents', () => {
  it('shows your hosted game as waiting, a joined game as confirmed and a free game as open', async () => {
    const me = await signUp('me13@example.com');
    const host = await signUp('host13@example.com');
    createGame(me, offer({ time: '17:30' }), now);
    const joined = createGame(host, offer({ time: '19:00' }), now);
    joinGame(me, joined.id, now);
    createGame(host, offer({ day: 'Sat', time: '09:00' }), now);

    const events = listCalendarEvents(me, from, to, now);

    expect(events).toContainEqual(
      expect.objectContaining({
        kind: 'game',
        time: '17:30',
        confirmed: false,
        canLeave: false,
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: 'game',
        id: joined.id,
        title: 'Host13',
        confirmed: true,
        canLeave: true,
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'open', time: '09:00', host: 'Host13' }),
    );
  });

  it('shows a game you left as open again', async () => {
    const host = await signUp('host18@example.com');
    const player = await signUp('player18@example.com');
    const { id } = createGame(host, offer(), now);
    joinGame(player, id, now);

    leaveGame(player, id, now);

    expect(listCalendarEvents(player, from, to, now)).toContainEqual(
      expect.objectContaining({ kind: 'open', id }),
    );
  });

  it('offers neither joining nor leaving once a game has started, later the same day', async () => {
    const host = await signUp('host20@example.com');
    const player = await signUp('player20@example.com');
    const otherHost = await signUp('host23@example.com');
    const joined = createGame(host, offer(), now);
    const missed = createGame(otherHost, offer(), now);
    joinGame(player, joined.id, now);

    const events = listCalendarEvents(player, from, to, afterTheGameStarted);

    expect(events).toContainEqual(expect.objectContaining({ id: joined.id, canLeave: false }));
    expect(events.some((event) => event.id === missed.id)).toBe(false);
  });

  describe('whether you can cancel', () => {
    function canCancel(user: User, gameId: string, at: Date = now): boolean {
      const event = listCalendarEvents(user, from, to, at).find(({ id }) => id === gameId);
      if (event?.kind !== 'game') throw new Error('Expected a game of this player');
      return event.canCancel;
    }

    it('allows it for the host, before and after others join, and never for a guest', async () => {
      const host = await signUp('host29@example.com');
      const player = await signUp('player29@example.com');
      const { id } = createGame(host, offer({ format: 'doubles' }), now);
      expect(canCancel(host, id)).toBe(true);

      joinGame(player, id, now);

      expect(canCancel(host, id)).toBe(true);
      expect(canCancel(player, id)).toBe(false);
    });

    it('does not allow it once the game has started', async () => {
      const host = await signUp('host31@example.com');
      const { id } = createGame(host, offer(), now);

      expect(canCancel(host, id, afterTheGameStarted)).toBe(false);
    });
  });

  it('hides a game that is already full for everyone else', async () => {
    const host = await signUp('host14@example.com');
    const player = await signUp('player14@example.com');
    const viewer = await signUp('viewer14@example.com');
    const { id } = createGame(host, offer({ time: '20:00' }), now);
    joinGame(player, id, now);

    expect(listCalendarEvents(viewer, from, to, now).some((event) => event.id === id)).toBe(false);
  });

  it('rejects a range longer than two months', async () => {
    const viewer = await signUp('viewer15@example.com');

    expectDomainError(
      () => listCalendarEvents(viewer, from, isoDateSchema.parse('2027-03-01')),
      'validation',
    );
  });

  it('answers for the last date there is, with no day after it to name', async () => {
    const viewer = await signUp('viewer16@example.com');
    const lastDay = isoDateSchema.parse('9999-12-31');

    expect(listCalendarEvents(viewer, lastDay, lastDay)).toEqual([]);
  });
});
