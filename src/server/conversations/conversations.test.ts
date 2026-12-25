// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { newGameSchema, type NewGame } from '@/entities/player';
import type { User } from '@/entities/user';
import { isoDateSchema } from '@/shared/lib';
import { db } from '../db';
import {
  createGame,
  deleteGame,
  joinGame,
  leaveGame,
  listCalendarEvents,
  listOpenGames,
} from '../games';
import { DomainError } from '../http';
import { addCity } from '../testing/cities';
import { deleteAccount } from '../auth';
import { createPlayer, krakowId } from '../testing/players';
import {
  deliveriesOf,
  listConversations,
  listMessages,
  listPartnerIds,
  listWaitingMessages,
  markRead,
  removeWaitingMessage,
  respondToInvite,
  sendMessage,
} from './conversations';

const start = new Date('2026-11-05T10:00:00.000Z');

function at(seconds: number): Date {
  return new Date(start.getTime() + seconds * 1000);
}

function send(from: User, to: User, text: string, seconds: number, clientMessageId = randomUUID()) {
  return sendMessage(from, { recipientId: to.id, clientMessageId, text }, at(seconds));
}

function newEmail(name: string): string {
  return `${name}.${randomUUID().slice(0, 8)}@example.com`;
}

async function pair(): Promise<{ ana: User; ben: User }> {
  return { ana: await createPlayer(newEmail('ana')), ben: await createPlayer(newEmail('ben')) };
}

function kindOf(run: () => void): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof DomainError ? error.kind : 'other';
  }
  return undefined;
}

describe('sendMessage', () => {
  it('creates the conversation with the first message, for both players', async () => {
    const { ana, ben } = await pair();

    const sent = send(ana, ben, 'Saturday at 10?', 0);

    expect(sent.forAuthor.conversation.partner.id).toBe(ben.id);
    expect(sent.forOther.conversation.partner.id).toBe(ana.id);
    expect(sent.forAuthor.conversation.id).toBe(sent.forOther.conversation.id);
    expect(listConversations(ben)).toHaveLength(1);
  });

  it('keeps one conversation per pair, whoever writes first', async () => {
    const { ana, ben } = await pair();

    const first = send(ana, ben, 'Hi', 0);
    send(ben, ana, 'Hello', 1);

    expect(listConversations(ana)).toHaveLength(1);
    expect(listMessages(ana, first.forAuthor.conversation.id).map((m) => m.text)).toEqual([
      'Hi',
      'Hello',
    ]);
  });

  it('saves a message once when the same client message id is sent again', async () => {
    const { ana, ben } = await pair();
    const clientMessageId = randomUUID();

    const first = send(ana, ben, 'Hi', 0, clientMessageId);
    const again = send(ana, ben, 'Hi', 5, clientMessageId);

    expect(again.forAuthor.message.id).toBe(first.forAuthor.message.id);
    expect(listMessages(ana, first.forAuthor.conversation.id)).toHaveLength(1);
  });

  it('refuses a message to yourself', async () => {
    const { ana } = await pair();

    expect(kindOf(() => send(ana, ana, 'Hi', 0))).toBe('validation');
  });

  it('answers not found for a player who does not exist', async () => {
    const { ana } = await pair();

    expect(
      kindOf(() =>
        sendMessage(ana, { recipientId: randomUUID(), clientMessageId: randomUUID(), text: 'Hi' }),
      ),
    ).toBe('notFound');
  });

  it('answers not found for a player in another city, and saves nothing', async () => {
    const { ana } = await pair();
    const gdansk = addCity('gdansk-chat');
    const stranger = await createPlayer(newEmail('stranger'), gdansk.id);

    expect(kindOf(() => send(ana, stranger, 'Hi', 0))).toBe('notFound');

    expect(listConversations(ana)).toHaveLength(0);
    expect(listConversations(stranger)).toHaveLength(0);
  });
});

describe('invites', () => {
  async function trio(): Promise<{ ana: User; ben: User; cleo: User }> {
    return { ...(await pair()), cleo: await createPlayer(newEmail('cleo')) };
  }

  function courtName(): string {
    const row = db
      .prepare('SELECT name FROM courts WHERE city_id = ? AND removed_at IS NULL LIMIT 1')
      .get(krakowId());
    return z.object({ name: z.string() }).parse(row).name;
  }

  const gameDay = '2026-11-12';

  function invite(from: User, to: User, seconds = 1) {
    return sendMessage(
      from,
      {
        recipientId: to.id,
        clientMessageId: randomUUID(),
        text: 'Play?',
        invite: { court: courtName(), date: gameDay, time: '10:00', durationMinutes: 90 },
      },
      at(seconds),
    );
  }

  function respond(
    user: User,
    inviteId: string,
    action: 'accept' | 'decline' | 'cancel',
    seconds = 5,
  ) {
    return respondToInvite(user, { inviteId, action }, at(seconds));
  }

  function inviteIdOf(sent: ReturnType<typeof invite>): string {
    return sent.forAuthor.message.invite?.id ?? '';
  }

  function calendarOf(user: User) {
    return listCalendarEvents(
      user,
      isoDateSchema.parse('2026-11-09'),
      isoDateSchema.parse('2026-11-15'),
    );
  }

  it('shows a pending invite to both players, and creates no game yet', async () => {
    const { ana, ben } = await trio();

    const sent = invite(ana, ben);

    expect(sent.forOther.message.invite).toMatchObject({
      status: 'pending',
      proposerId: ana.id,
      date: gameDay,
      time: '10:00',
    });
    expect(calendarOf(ana)).toEqual([]);
    expect(calendarOf(ben)).toEqual([]);
  });

  it('puts an accepted game in both calendars, with the other player as the title', async () => {
    const { ana, ben } = await trio();
    const sent = invite(ana, ben);

    respond(ben, inviteIdOf(sent), 'accept');

    expect(calendarOf(ana)).toEqual([
      expect.objectContaining({
        kind: 'game',
        title: expect.stringContaining('Ben'),
        confirmed: true,
        canLeave: false,
        canCancel: false,
        date: gameDay,
        time: '10:00',
      }),
    ]);
    expect(calendarOf(ben)).toEqual([
      expect.objectContaining({
        kind: 'game',
        title: expect.stringContaining('Ana'),
        confirmed: true,
        canLeave: false,
        canCancel: false,
      }),
    ]);
  });

  it('writes a reply when the invite is accepted, and makes the game the plan', async () => {
    const { ana, ben } = await trio();
    const sent = invite(ana, ben);

    const answer = respond(ben, inviteIdOf(sent), 'accept');

    expect(answer.updated.forAuthor.message.invite?.status).toBe('accepted');
    expect(answer.reply?.forOther.message.text).toContain('Accepted');
    expect(answer.reply?.forOther.conversation.unreadCount).toBeGreaterThan(0);
    expect(listConversations(ana, at(6))[0]?.plan).toMatchObject({
      date: gameDay,
      time: '10:00',
      endsAt: '2026-11-12T10:30:00.000Z',
    });
    expect(listConversations(ben, at(6))[0]?.plan).toMatchObject({
      date: gameDay,
      time: '10:00',
    });
  });

  it('never shows an invite game to a third player, as an open game or in their calendar', async () => {
    const { ana, ben, cleo } = await trio();
    respond(ben, inviteIdOf(invite(ana, ben)), 'accept');

    expect(calendarOf(cleo)).toEqual([]);
    expect(listOpenGames(cleo, at(6)).filter((game) => game.hostName === 'Ana')).toEqual([]);
  });

  it('keeps an invite game out of the open games API', async () => {
    const { ana, ben, cleo } = await trio();
    respond(ben, inviteIdOf(invite(ana, ben)), 'accept');
    const { id } = z
      .object({ id: z.string() })
      .parse(db.prepare('SELECT id FROM games WHERE host_id = ?').get(ana.id));

    expect(kindOf(() => joinGame(cleo, id, at(6)))).toBe('notFound');
    expect(kindOf(() => leaveGame(ben, id, at(6)))).toBe('notFound');
    expect(kindOf(() => deleteGame(ana, id))).toBe('notFound');
  });

  it('repeats an accept without a second game or a second reply', async () => {
    const { ana, ben } = await trio();
    const sent = invite(ana, ben);

    respond(ben, inviteIdOf(sent), 'accept');
    const again = respond(ben, inviteIdOf(sent), 'accept', 6);

    expect(again.reply).toBeUndefined();
    expect(calendarOf(ana)).toHaveLength(1);
    expect(listMessages(ben, sent.forAuthor.conversation.id)).toHaveLength(2);
  });

  it('declines and cancels without a game', async () => {
    const { ana, ben } = await trio();
    const declined = invite(ana, ben);
    const cancelled = invite(ana, ben, 2);

    const answer = respond(ben, inviteIdOf(declined), 'decline');
    respond(ana, inviteIdOf(cancelled), 'cancel');

    expect(answer.updated.forOther.message.invite?.status).toBe('declined');
    expect(calendarOf(ana)).toEqual([]);
    expect(calendarOf(ben)).toEqual([]);
  });

  it('refuses a change of mind after the invite was answered', async () => {
    const { ana, ben } = await trio();
    const accepted = invite(ana, ben);
    const declined = invite(ana, ben, 2);
    respond(ben, inviteIdOf(accepted), 'accept');
    respond(ben, inviteIdOf(declined), 'decline');

    expect(kindOf(() => respond(ben, inviteIdOf(accepted), 'decline', 7))).toBe('conflict');
    expect(kindOf(() => respond(ben, inviteIdOf(declined), 'accept', 7))).toBe('conflict');
    expect(kindOf(() => respond(ana, inviteIdOf(accepted), 'cancel', 7))).toBe('conflict');
  });

  it('refuses to accept after the time has passed, and shows the invite as expired', async () => {
    const { ana, ben } = await trio();
    const sent = invite(ana, ben);
    const afterwards = new Date('2026-11-12T12:00:00.000Z');

    expect(
      kindOf(() =>
        respondToInvite(ben, { inviteId: inviteIdOf(sent), action: 'accept' }, afterwards),
      ),
    ).toBe('conflict');
    expect(
      listMessages(ben, sent.forAuthor.conversation.id, {}, afterwards).at(-1)?.invite?.status,
    ).toBe('expired');
  });

  describe('cancelling a confirmed game', () => {
    function notificationsFor(user: User) {
      return db
        .prepare(
          'SELECT type, game_id, actor_id, delivered_at FROM notifications WHERE user_id = ?',
        )
        .all(user.id);
    }

    function cancelGame(user: User, inviteId: string, reason?: string, seconds = 10) {
      return respondToInvite(user, { inviteId, action: 'cancelGame', reason }, at(seconds));
    }

    it.each(['proposer', 'invitee'] as const)(
      'lets the %s cancel, and takes the game out of both calendars and the plan',
      async (who) => {
        const { ana, ben } = await trio();
        const sent = invite(ana, ben);
        respond(ben, inviteIdOf(sent), 'accept');
        const canceller = who === 'proposer' ? ana : ben;

        const answer = cancelGame(canceller, inviteIdOf(sent));

        expect(answer.updated.forOther.message.invite).toMatchObject({
          status: 'cancelled',
          cancelledBy: canceller.id,
          gameCancelledAt: at(10).toISOString(),
        });
        expect(calendarOf(ana)).toEqual([]);
        expect(calendarOf(ben)).toEqual([]);
        expect(listConversations(ana, at(11))[0]?.plan).toBeUndefined();
      },
    );

    it('keeps the game row and writes an undelivered notification for the other player', async () => {
      const { ana, ben } = await trio();
      const sent = invite(ana, ben);
      respond(ben, inviteIdOf(sent), 'accept');
      const gameId = z
        .object({ game_id: z.string() })
        .parse(
          db.prepare('SELECT game_id FROM game_invites WHERE id = ?').get(inviteIdOf(sent)),
        ).game_id;

      cancelGame(ben, inviteIdOf(sent));

      expect(db.prepare('SELECT cancelled_by FROM games WHERE id = ?').get(gameId)).toEqual({
        cancelled_by: ben.id,
      });
      expect(notificationsFor(ana)).toEqual([
        { type: 'game_cancelled', game_id: gameId, actor_id: ben.id, delivered_at: null },
      ]);
      expect(notificationsFor(ben)).toEqual([]);
    });

    it('posts the reason as a message from the player who cancelled', async () => {
      const { ana, ben } = await trio();
      const sent = invite(ana, ben);
      respond(ben, inviteIdOf(sent), 'accept');

      const answer = cancelGame(ben, inviteIdOf(sent), "  I'm ill, sorry ");

      expect(answer.reply?.forOther.message).toMatchObject({
        senderId: ben.id,
        text: "Game cancelled: I'm ill, sorry",
      });
    });

    it('posts "Game cancelled" without a reason, and changes nothing when repeated', async () => {
      const { ana, ben } = await trio();
      const sent = invite(ana, ben);
      respond(ben, inviteIdOf(sent), 'accept');

      expect(cancelGame(ana, inviteIdOf(sent)).reply?.forOther.message.text).toBe('Game cancelled');
      expect(listConversations(ben, at(11))[0]?.unreadCount).toBeGreaterThan(0);
      expect(cancelGame(ben, inviteIdOf(sent), 'again', 12).reply).toBeUndefined();

      expect(notificationsFor(ben)).toHaveLength(1);
      expect(notificationsFor(ana)).toHaveLength(0);
    });

    it('refuses a game that has started, and an invite that was never accepted', async () => {
      const { ana, ben } = await trio();
      const accepted = invite(ana, ben);
      respond(ben, inviteIdOf(accepted), 'accept');
      const pending = invite(ana, ben, 2);
      const started = new Date('2026-11-12T09:05:00.000Z');

      expect(
        kindOf(() =>
          respondToInvite(ben, { inviteId: inviteIdOf(accepted), action: 'cancelGame' }, started),
        ),
      ).toBe('conflict');
      expect(kindOf(() => cancelGame(ana, inviteIdOf(pending)))).toBe('conflict');
      expect(calendarOf(ana)).toHaveLength(1);
    });

    it('answers not found to a player outside the conversation', async () => {
      const { ana, ben, cleo } = await trio();
      const sent = invite(ana, ben);
      respond(ben, inviteIdOf(sent), 'accept');

      expect(kindOf(() => cancelGame(cleo, inviteIdOf(sent)))).toBe('notFound');
    });

    it('frees the time, so another game then can be accepted', async () => {
      const { ana, ben, cleo } = await trio();
      const first = invite(cleo, ben);
      respond(ben, inviteIdOf(first), 'accept');
      cancelGame(cleo, inviteIdOf(first));

      expect(
        kindOf(() => respond(ben, inviteIdOf(invite(ana, ben, 2)), 'accept', 12)),
      ).toBeUndefined();
    });
  });

  describe('clashes', () => {
    it('refuses to accept when the player already has a game then, and changes nothing', async () => {
      const { ana, ben, cleo } = await trio();
      respond(ben, inviteIdOf(invite(cleo, ben)), 'accept');
      const sent = invite(ana, ben, 2);
      const messagesBefore = listMessages(ana, sent.forAuthor.conversation.id, {}, at(6)).length;

      let message = '';
      try {
        respond(ben, inviteIdOf(sent), 'accept', 6);
      } catch (error) {
        expect(error).toBeInstanceOf(DomainError);
        if (error instanceof DomainError) {
          expect(error.kind).toBe('conflict');
          message = error.message;
        }
      }

      expect(message).toBe(
        `You already have a game then: Thu 12 Nov · 10:00–11:30 at ${courtName()}.`,
      );
      const thread = listMessages(ana, sent.forAuthor.conversation.id, {}, at(6));
      expect(thread).toHaveLength(messagesBefore);
      expect(thread.at(-1)?.invite?.status).toBe('pending');
      expect(calendarOf(ana)).toEqual([]);
    });

    it("does not check the proposer's games, so a busy proposer can still be accepted", async () => {
      const { ana, ben, cleo } = await trio();
      respond(cleo, inviteIdOf(invite(ana, cleo)), 'accept');
      const sent = invite(ana, ben, 2);

      expect(
        respond(ben, inviteIdOf(sent), 'accept', 6).updated.forOther.message.invite?.status,
      ).toBe('accepted');
    });

    it('lets the player accept a game that starts as their other game ends', async () => {
      const { ana, ben, cleo } = await trio();
      respond(ben, inviteIdOf(invite(cleo, ben)), 'accept');
      const later = sendMessage(
        ana,
        {
          recipientId: ben.id,
          clientMessageId: randomUUID(),
          text: 'Play?',
          invite: { court: courtName(), date: gameDay, time: '11:30', durationMinutes: 60 },
        },
        at(2),
      );

      expect(kindOf(() => respond(ben, inviteIdOf(later), 'accept', 6))).toBeUndefined();
    });
  });

  it('keeps the length of the invite and gives the game the same length', async () => {
    const { ana, ben } = await trio();
    const sent = sendMessage(
      ana,
      {
        recipientId: ben.id,
        clientMessageId: randomUUID(),
        text: 'Play?',
        invite: { court: courtName(), date: gameDay, time: '10:00', durationMinutes: 120 },
      },
      at(1),
    );

    expect(sent.forOther.message.invite).toMatchObject({
      durationMinutes: 120,
      startsAt: '2026-11-12T09:00:00.000Z',
      endsAt: '2026-11-12T11:00:00.000Z',
    });
    respond(ben, inviteIdOf(sent), 'accept');
    expect(calendarOf(ben)).toEqual([
      expect.objectContaining({ time: '10:00', endsAt: '2026-11-12T11:00:00.000Z' }),
    ]);
  });

  it('lets only the invited player answer and only the proposer cancel', async () => {
    const { ana, ben } = await trio();
    const sent = invite(ana, ben);

    expect(kindOf(() => respond(ana, inviteIdOf(sent), 'accept'))).toBe('forbidden');
    expect(kindOf(() => respond(ben, inviteIdOf(sent), 'cancel'))).toBe('forbidden');
  });

  it('answers not found to a stranger and to a player in another city', async () => {
    const { ana, ben, cleo } = await trio();
    const sent = invite(ana, ben);
    const gdansk = addCity('gdansk-invite');
    const outsider = await createPlayer(newEmail('outsider'), gdansk.id);

    expect(kindOf(() => respond(cleo, inviteIdOf(sent), 'accept'))).toBe('notFound');
    expect(kindOf(() => respond(outsider, inviteIdOf(sent), 'accept'))).toBe('notFound');
    expect(kindOf(() => respond(ben, randomUUID(), 'accept'))).toBe('notFound');
  });

  it('refuses an invite for a court of another city, or a time in the past', async () => {
    const { ana, ben } = await trio();
    const gdansk = addCity('gdansk-court');
    const request = (court: string, date: string) => () =>
      sendMessage(
        ana,
        {
          recipientId: ben.id,
          clientMessageId: randomUUID(),
          text: 'Play?',
          invite: { court, date, time: '10:00', durationMinutes: 90 },
        },
        at(1),
      );

    expect(kindOf(request(gdansk.court, gameDay))).toBe('validation');
    expect(kindOf(request(courtName(), '2026-11-04'))).toBe('validation');
    expect(kindOf(request(courtName(), '2027-06-01'))).toBe('validation');
    expect(listConversations(ben)).toHaveLength(0);
  });

  it('saves an invite once when the same client message id is sent again', async () => {
    const { ana, ben } = await trio();
    const clientMessageId = randomUUID();
    const send = () =>
      sendMessage(
        ana,
        {
          recipientId: ben.id,
          clientMessageId,
          text: 'Play?',
          invite: { court: courtName(), date: gameDay, time: '10:00', durationMinutes: 90 },
        },
        at(1),
      );

    const first = send();
    const again = send();

    expect(again.forAuthor.message.invite?.id).toBe(first.forAuthor.message.invite?.id);
  });
});

describe('listConversations', () => {
  it('shows the most recent conversation first, with the last message', async () => {
    const { ana, ben } = await pair();
    const cleo = await createPlayer(newEmail('cleo'));
    send(ana, ben, 'First', 0);
    send(ana, cleo, 'Second', 10);

    expect(listConversations(ana).map((c) => c.lastMessage.text)).toEqual(['Second', 'First']);
  });

  it('never includes an email', async () => {
    const { ana, ben } = await pair();
    send(ana, ben, 'Hi', 0);

    expect(JSON.stringify(listConversations(ana))).not.toContain('@example.com');
  });

  it('hides a conversation with someone who moved to another city', async () => {
    const { ana, ben } = await pair();
    send(ana, ben, 'Hi', 0);
    const city = addCity('moved-chat');

    db.prepare(
      'UPDATE profiles SET city_id = ?, district_id = (SELECT id FROM districts WHERE city_id = ?) WHERE user_id = ?',
    ).run(city.id, city.id, ben.id);

    expect(listConversations(ana)).toHaveLength(0);
  });
});

describe('the next game shown in a conversation', () => {
  const posted: string[] = [];

  // The database is shared by the file, and an open game shows in every player's calendar.
  afterEach(() => {
    for (const id of posted.splice(0)) db.prepare('DELETE FROM games WHERE id = ?').run(id);
  });

  /** An open game on Saturday 7 Nov at 09:00 in Kraków, two days after `start`. */
  function post(host: User, overrides: Partial<NewGame> = {}): string {
    const game = newGameSchema.parse({
      day: 'Sat',
      time: '09:00',
      durationMinutes: 90,
      format: 'singles',
      rating: 3.5,
      court: 'Park Jordana',
      lookingFor: 'nearLevel',
      note: '',
      ...overrides,
    });
    const { id } = createGame(host, game, start);
    posted.push(id);
    return id;
  }

  function planOf(user: User, other: User, now = at(10)) {
    return listConversations(user, now).find(({ partner }) => partner.id === other.id)?.plan;
  }

  const saturday = {
    court: 'Park Jordana',
    date: '2026-11-07',
    time: '09:00',
    endsAt: '2026-11-07T09:30:00.000Z',
  };

  it('is an open game one of them joined, for both, until the player leaves', async () => {
    const { ana, ben } = await pair();
    const gameId = post(ana);
    send(ben, ana, 'Hi', 1);
    expect(planOf(ben, ana)).toBeUndefined();

    joinGame(ben, gameId, start);

    expect(planOf(ana, ben)).toEqual(saturday);
    expect(planOf(ben, ana)).toEqual(saturday);

    leaveGame(ben, gameId, start);

    expect(planOf(ana, ben)).toBeUndefined();
    expect(planOf(ben, ana)).toBeUndefined();
  });

  it('is gone when the host cancels the game', async () => {
    const { ana, ben } = await pair();
    const gameId = post(ana);
    joinGame(ben, gameId, start);

    deleteGame(ana, gameId, at(2));

    expect(planOf(ana, ben)).toBeUndefined();
    expect(planOf(ben, ana)).toBeUndefined();
  });

  it('is the sooner of a game agreed in the chat and an open game', async () => {
    const { ana, ben } = await pair();
    const invite = { court: 'Park Jordana', date: '2026-11-12', time: '10:00' };
    const sent = sendMessage(
      ana,
      {
        recipientId: ben.id,
        clientMessageId: randomUUID(),
        text: 'Play?',
        invite: { ...invite, durationMinutes: 90 },
      },
      at(1),
    );
    const inviteId = sent.forAuthor.message.invite?.id ?? '';
    respondToInvite(ben, { inviteId, action: 'accept' }, at(2));
    expect(planOf(ben, ana)).toMatchObject(invite);

    joinGame(ben, post(ana), start);

    expect(planOf(ben, ana)).toEqual(saturday);
  });

  it('is gone once the game starts', async () => {
    const { ana, ben } = await pair();
    joinGame(ben, post(ana), start);

    expect(planOf(ben, ana, new Date('2026-11-07T07:59:59.000Z'))).toEqual(saturday);
    expect(planOf(ben, ana, new Date('2026-11-07T08:00:00.000Z'))).toBeUndefined();
  });

  it('shows a doubles game between any two players in it, and to nobody else', async () => {
    const { ana, ben } = await pair();
    const { ana: cleo, ben: dan } = await pair();
    const gameId = post(ana, { format: 'doubles' });
    joinGame(ben, gameId, start);
    joinGame(cleo, gameId, start);
    send(ben, cleo, 'Hi', 1);
    send(dan, ben, 'Hi', 2);

    expect(planOf(ben, ana)).toEqual(saturday);
    expect(planOf(ben, cleo)).toEqual(saturday);
    expect(planOf(cleo, ben)).toEqual(saturday);
    expect(planOf(dan, ben)).toBeUndefined();
    expect(planOf(ben, dan)).toBeUndefined();
  });

  it('leaves out a game on a court in another city', async () => {
    const { ana, ben } = await pair();
    const gameId = post(ana);
    joinGame(ben, gameId, start);
    const elsewhere = addCity('gdansk-plan');

    db.prepare(
      'UPDATE games SET court_id = (SELECT id FROM courts WHERE city_id = ?) WHERE id = ?',
    ).run(elsewhere.id, gameId);

    expect(planOf(ben, ana)).toBeUndefined();
  });
});

describe('unread and markRead', () => {
  it('counts the messages from the other player that the viewer has not read', async () => {
    const { ana, ben } = await pair();
    send(ana, ben, 'One', 0);
    send(ana, ben, 'Two', 1);

    expect(listConversations(ben)[0]?.unreadCount).toBe(2);
    expect(listConversations(ana)[0]?.unreadCount).toBe(0);
  });

  it('clears the count once read, and counts a message that arrives later', async () => {
    const { ana, ben } = await pair();
    const { forAuthor } = send(ana, ben, 'One', 0);

    markRead(ben, forAuthor.conversation.id);
    markRead(ben, forAuthor.conversation.id);
    expect(listConversations(ben)[0]?.unreadCount).toBe(0);

    send(ana, ben, 'Two', 1);
    expect(listConversations(ben)[0]?.unreadCount).toBe(1);
  });

  it('counts messages sent in the same millisecond as the one that was read', async () => {
    const { ana, ben } = await pair();
    const { forAuthor } = send(ana, ben, 'One', 0);
    markRead(ben, forAuthor.conversation.id);

    send(ana, ben, 'Two', 0);
    send(ana, ben, 'Three', 0);

    expect(listConversations(ben)[0]?.unreadCount).toBe(2);
  });

  it('refuses a stranger', async () => {
    const { ana, ben } = await pair();
    const { forAuthor } = send(ana, ben, 'Hi', 0);
    const stranger = await createPlayer(newEmail('eve'));

    expect(kindOf(() => markRead(stranger, forAuthor.conversation.id))).toBe('notFound');
    expect(kindOf(() => listMessages(stranger, forAuthor.conversation.id))).toBe('notFound');
  });
});

describe('listMessages', () => {
  it('returns the messages after a cursor, oldest first', async () => {
    const { ana, ben } = await pair();
    const first = send(ana, ben, 'One', 0);
    send(ben, ana, 'Two', 1);
    send(ana, ben, 'Three', 2);

    const missed = listMessages(ben, first.forAuthor.conversation.id, {
      after: first.forAuthor.message.id,
    });

    expect(missed.map((m) => m.text)).toEqual(['Two', 'Three']);
  });

  it('keeps the order of messages sent in the same millisecond', async () => {
    const { ana, ben } = await pair();
    const first = send(ana, ben, 'One', 0);
    for (const text of ['Two', 'Three', 'Four', 'Five']) send(ana, ben, text, 0);

    const all = listMessages(ben, first.forAuthor.conversation.id);
    const after = listMessages(ben, first.forAuthor.conversation.id, {
      after: first.forAuthor.message.id,
    });

    expect(all.map((m) => m.text)).toEqual(['One', 'Two', 'Three', 'Four', 'Five']);
    expect(after.map((m) => m.text)).toEqual(['Two', 'Three', 'Four', 'Five']);
  });

  it('answers not found for a cursor from another conversation', async () => {
    const { ana, ben } = await pair();
    const cleo = await createPlayer(newEmail('cleo'));
    const mine = send(ana, ben, 'One', 0);
    const other = send(ana, cleo, 'Elsewhere', 1);

    expect(
      kindOf(() =>
        listMessages(ana, mine.forAuthor.conversation.id, { after: other.forAuthor.message.id }),
      ),
    ).toBe('notFound');
  });
});

describe('messages about open games', () => {
  const summary = 'Fri 6 Nov · 18:30–20:00 at Park Jordana';

  async function hostAndPlayers() {
    const { ana: host, ben } = await pair();
    const { ana: cleo } = await pair();
    const game = createGame(
      host,
      newGameSchema.parse({
        day: 'Tomorrow',
        time: '18:30',
        durationMinutes: 90,
        format: 'doubles',
        rating: 3.5,
        court: 'Park Jordana',
        lookingFor: 'nearLevel',
        note: 'Ring me at the gate',
      }),
      at(0),
    );
    return { host, ben, cleo, id: game.id };
  }

  function textsOf(user: User, other: User): readonly string[] {
    const chat = listConversations(user, at(60)).find(({ partner }) => partner.id === other.id);
    return chat === undefined
      ? []
      : listMessages(user, chat.id, {}, at(60)).map((message) => message.text);
  }

  function notificationsOf(user: User) {
    return db.prepare('SELECT type, actor_id FROM notifications WHERE user_id = ?').all(user.id);
  }

  it('tells the host who joined and who left, once each', async () => {
    const { host, ben, id } = await hostAndPlayers();

    joinGame(ben, id, at(1));
    joinGame(ben, id, at(2));
    leaveGame(ben, id, at(3));
    leaveGame(ben, id, at(4));

    expect(textsOf(host, ben)).toEqual([
      `I joined your game: ${summary}`,
      `I left your game: ${summary}`,
    ]);
    expect(listConversations(host, at(5))[0]?.unreadCount).toBe(2);
  });

  it('keeps unread messages from the host unread when the player joins', async () => {
    const { host, ben, id } = await hostAndPlayers();
    send(host, ben, 'Bring balls please', 1);

    joinGame(ben, id, at(2));

    expect(listConversations(ben, at(3))[0]?.unreadCount).toBe(1);
  });

  it('writes nothing when the join is refused', async () => {
    const { host, id } = await hostAndPlayers();

    expect(kindOf(() => joinGame(host, id, at(1)))).toBe('conflict');
    expect(listConversations(host, at(2))).toEqual([]);
  });

  it('tells everyone who joined when the host cancels, and only them', async () => {
    const { host, ben, cleo, id } = await hostAndPlayers();
    joinGame(ben, id, at(1));

    deleteGame(host, id, at(2));

    expect(textsOf(ben, host)).toContain(`Game cancelled: ${summary}`);
    expect(notificationsOf(ben)).toEqual([{ type: 'game_cancelled', actor_id: host.id }]);
    expect(textsOf(cleo, host)).toEqual([]);
    expect(notificationsOf(host)).toEqual([]);
  });

  it('tells the players when the host deletes their account', async () => {
    const { host, ben, id } = await hostAndPlayers();
    joinGame(ben, id, at(1));

    await deleteAccount(host, 'serve-and-volley', at(2));

    expect(textsOf(ben, host)).toContain(`Game cancelled: ${summary}`);
    expect(notificationsOf(ben)).toEqual([{ type: 'game_cancelled', actor_id: host.id }]);
    expect(db.prepare('SELECT cancelled_by, note FROM games WHERE id = ?').get(id)).toEqual({
      cancelled_by: null,
      note: '',
    });
  });

  it('removes a game nobody joined together with the account of its host', async () => {
    const { host, id } = await hostAndPlayers();

    await deleteAccount(host, 'serve-and-volley', at(2));

    expect(db.prepare('SELECT id FROM games WHERE id = ?').get(id)).toBeUndefined();
  });

  it('tells the host and frees the spot when a player deletes their account', async () => {
    const { host, ben, cleo, id } = await hostAndPlayers();
    joinGame(ben, id, at(1));

    await deleteAccount(ben, 'serve-and-volley', at(2));

    expect(textsOf(host, ben)).toContain(`I left your game: ${summary}`);
    expect(joinGame(cleo, id, at(3)).spotsOpen).toBe(2);
  });

  describe('waiting to be pushed', () => {
    it('gives each player their own view, until the message is removed', async () => {
      const { host, ben, id } = await hostAndPlayers();
      listWaitingMessages().forEach(removeWaitingMessage);

      joinGame(ben, id, at(1));

      const [messageId = ''] = listWaitingMessages();
      const deliveries = deliveriesOf(messageId, at(2));
      expect(deliveries).toHaveLength(2);
      expect(deliveries.find(({ playerId }) => playerId === host.id)).toMatchObject({
        otherId: ben.id,
        event: { conversation: { partner: { id: ben.id }, unreadCount: 1 } },
      });
      removeWaitingMessage(messageId);
      expect(listWaitingMessages()).toEqual([]);
    });

    it('leaves out a player whose account is gone', async () => {
      const { host, ben, id } = await hostAndPlayers();
      joinGame(ben, id, at(1));
      listWaitingMessages().forEach(removeWaitingMessage);

      await deleteAccount(host, 'serve-and-volley', at(2));

      const deliveries = listWaitingMessages().flatMap((messageId) => deliveriesOf(messageId));
      expect(deliveries.map(({ playerId }) => playerId)).toEqual([ben.id]);
    });

    it('does not queue what was written in the chat, which is pushed at once', async () => {
      const { ana, ben } = await pair();
      listWaitingMessages().forEach(removeWaitingMessage);

      send(ana, ben, 'Hi', 0);

      expect(listWaitingMessages()).toEqual([]);
    });
  });
});

describe('listPartnerIds', () => {
  it('lists the people the player has a conversation with', async () => {
    const { ana, ben } = await pair();
    send(ana, ben, 'Hi', 0);

    expect(listPartnerIds(ana.id)).toEqual([ben.id]);
    expect(listPartnerIds(ben.id)).toEqual([ana.id]);
  });
});

describe('a deleted account', () => {
  async function chatWithDeletedBen(): Promise<{ ana: User; ben: User }> {
    const { ana, ben } = await pair();
    send(ana, ben, 'Saturday at 10?', 0);
    send(ben, ana, 'Sure', 1);
    await deleteAccount(ben, 'serve-and-volley', at(10));
    return { ana, ben };
  }

  it('keeps the conversation and its history, shown as a deleted player', async () => {
    const { ana } = await chatWithDeletedBen();

    const [conversation] = listConversations(ana, at(20));

    expect(conversation?.partner).toMatchObject({
      name: 'Deleted player',
      subtitle: 'Account deleted',
      isDeleted: true,
    });
    expect(conversation?.lastMessage.text).toBe('Sure');
    const thread = listMessages(ana, conversation?.id ?? '', {}, at(20));
    expect(thread.map((message) => message.text)).toEqual(['Saturday at 10?', 'Sure']);
  });

  it('shows no email or profile of the deleted player', async () => {
    const { ana } = await chatWithDeletedBen();

    expect(JSON.stringify(listConversations(ana, at(20)))).not.toMatch(/deleted\.invalid|@/);
  });

  it('refuses a new message to the deleted player', async () => {
    const { ana, ben } = await chatWithDeletedBen();

    expect(kindOf(() => send(ana, ben, 'Are you there?', 30))).toBe('conflict');
    expect(listMessages(ana, listConversations(ana, at(20))[0]?.id ?? '', {}, at(30))).toHaveLength(
      2,
    );
  });

  it('cancels an open invite that involved the deleted player', async () => {
    const { ana, ben } = await pair();
    const day = '2026-11-12';
    const court = z
      .object({ name: z.string() })
      .parse(
        db
          .prepare('SELECT name FROM courts WHERE city_id = ? AND removed_at IS NULL LIMIT 1')
          .get(krakowId()),
      ).name;
    const sent = sendMessage(
      ana,
      {
        recipientId: ben.id,
        clientMessageId: randomUUID(),
        text: 'Play?',
        invite: { court, date: day, time: '10:00', durationMinutes: 90 },
      },
      at(0),
    );

    await deleteAccount(ben, 'serve-and-volley', at(5));

    const [conversation] = listConversations(ana, at(6));
    expect(sent.forAuthor.message.invite?.status).toBe('pending');
    expect(conversation?.lastMessage.invite?.status).toBe('cancelled');
  });

  describe('with a confirmed game', () => {
    const from = isoDateSchema.parse('2026-11-01');
    const to = isoDateSchema.parse('2026-11-30');

    function gamesOf(user: User, now: Date) {
      return listCalendarEvents(user, from, to, now).filter((event) => event.kind === 'game');
    }

    function agree(proposer: User, invitee: User): string {
      const { name: court } = z
        .object({ name: z.string() })
        .parse(
          db
            .prepare('SELECT name FROM courts WHERE city_id = ? AND removed_at IS NULL LIMIT 1')
            .get(krakowId()),
        );
      const sent = sendMessage(
        proposer,
        {
          recipientId: invitee.id,
          clientMessageId: randomUUID(),
          text: 'Play?',
          invite: { court, date: '2026-11-12', time: '10:00', durationMinutes: 90 },
        },
        at(0),
      );
      const inviteId = sent.forAuthor.message.invite?.id ?? '';
      respondToInvite(invitee, { inviteId, action: 'accept' }, at(1));
      return inviteId;
    }

    it('takes the game off the calendar of the player who proposed it, and frees the time', async () => {
      const { ana, ben } = await pair();
      const { ana: cleo } = await pair();
      agree(ana, ben);

      await deleteAccount(ben, 'serve-and-volley', at(5));

      expect(gamesOf(ana, at(6))).toEqual([]);
      expect(kindOf(() => agree(cleo, ana))).toBeUndefined();
    });

    it.each(['proposed', 'accepted'])(
      'tells the other player when the player who %s it leaves',
      async (role) => {
        const { ana, ben } = await pair();
        if (role === 'proposed') agree(ben, ana);
        else agree(ana, ben);
        const unreadBefore = listConversations(ana, at(4))[0]?.unreadCount ?? 0;

        await deleteAccount(ben, 'serve-and-volley', at(5));

        const [conversation] = listConversations(ana, at(6));
        expect(conversation?.lastMessage).toMatchObject({
          text: expect.stringMatching(/^Game cancelled: Thu 12 Nov · 10:00–11:30 at /),
          senderId: ben.id,
        });
        expect(conversation?.unreadCount).toBe(unreadBefore + 1);
        expect(conversation?.plan).toBeUndefined();
        expect(gamesOf(ana, at(6))).toEqual([]);
        const card = listMessages(ana, conversation?.id ?? '', {}, at(6)).find(
          (message) => message.invite !== undefined,
        );
        expect(card?.invite).toMatchObject({
          status: 'cancelled',
          gameCancelledAt: at(5).toISOString(),
        });
        expect(card?.invite?.cancelledBy).toBeUndefined();
        expect(
          db.prepare('SELECT type, actor_id FROM notifications WHERE user_id = ?').all(ana.id),
        ).toEqual([{ type: 'game_cancelled', actor_id: ben.id }]);
      },
    );

    it('keeps a game that was already played, against a deleted player', async () => {
      const { ana, ben } = await pair();
      agree(ana, ben);
      const afterTheGame = new Date('2026-11-13T10:00:00.000Z');

      await deleteAccount(ben, 'serve-and-volley', afterTheGame);

      expect(gamesOf(ana, afterTheGame)).toEqual([
        expect.objectContaining({ title: 'Deleted player', confirmed: true }),
      ]);
      expect(listConversations(ana, afterTheGame)[0]?.lastMessage.text).not.toBe('Game cancelled');
    });
  });

  it('leaves the other player unable to be reached by presence', async () => {
    const { ana, ben } = await chatWithDeletedBen();

    expect(listPartnerIds(ana.id)).not.toContain(ben.id);
  });
});
