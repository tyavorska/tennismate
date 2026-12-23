// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { newGameSchema } from '@/entities/player';
import { createGame } from '@/server/games';
import { createPlayer } from '@/server/testing/players';
import { createSessionToken } from '@/server/testing/sessions';
import { DELETE, PUT } from './route';

const cookie = vi.hoisted(() => ({ token: '' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: cookie.token }) }),
}));

describe('/api/games/[id]/participation', () => {
  it('stops a player who keeps joining and leaving, because each change messages the host', async () => {
    const host = await createPlayer('host.route@example.com');
    cookie.token = createSessionToken(await createPlayer('guest.route@example.com'));
    const { id } = createGame(
      host,
      newGameSchema.parse({
        day: 'Tomorrow',
        time: '18:30',
        durationMinutes: 90,
        format: 'singles',
        rating: 3.5,
        court: 'Park Jordana',
        lookingFor: 'nearLevel',
        note: '',
      }),
    );
    const context = { params: Promise.resolve({ id }) };
    const request = new Request(`http://localhost:3000/api/games/${id}/participation`);

    const statuses: number[] = [];
    for (let change = 0; change < 11; change++) {
      const respond = change % 2 === 0 ? PUT : DELETE;
      statuses.push((await respond(request, context)).status);
    }

    expect(statuses).toEqual([...Array.from({ length: 10 }, () => 200), 429]);
  });
});
