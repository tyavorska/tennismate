// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { routes } from '@/shared/config';
import { proxy } from './proxy';

function visitSignedOut(path: string): Response {
  return proxy(new NextRequest(new URL(path, 'http://localhost:3000')));
}

describe('proxy without a session cookie', () => {
  it.each([routes.terms, routes.privacy])('opens %s', (path) => {
    expect(visitSignedOut(path).headers.get('location')).toBeNull();
  });

  it('sends a protected page to sign-in', () => {
    expect(visitSignedOut(routes.players).headers.get('location')).toBe(
      'http://localhost:3000/sign-in?returnTo=%2Fplayers',
    );
  });
});
