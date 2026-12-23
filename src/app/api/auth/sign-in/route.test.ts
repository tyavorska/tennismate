// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { POST } from './route';

function signIn(email: string, ip: string): Promise<Response> {
  return POST(
    new Request('http://localhost:3000/api/auth/sign-in', {
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      body: JSON.stringify({ email, password: 'wrong-password' }),
    }),
  );
}

describe('POST /api/auth/sign-in', () => {
  it('stops one address that tries many accounts, and leaves other addresses alone', async () => {
    const attempts = Array.from({ length: 21 }, (_, index) => `player${index}@example.com`);
    const statuses: number[] = [];
    for (const email of attempts) statuses.push((await signIn(email, '203.0.113.1')).status);

    expect(statuses.slice(0, 20)).toEqual(Array.from({ length: 20 }, () => 401));
    expect(statuses[20]).toBe(429);
    expect((await signIn('player0@example.com', '203.0.113.2')).status).toBe(401);
  });

  it('stops repeated tries on one account after five', async () => {
    const statuses: number[] = [];
    for (let tries = 0; tries < 6; tries++) {
      statuses.push((await signIn('target@example.com', '203.0.113.3')).status);
    }

    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });
});
