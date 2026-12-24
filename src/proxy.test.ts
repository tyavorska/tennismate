// @vitest-environment node
import { NextRequest, type NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  heroAssignmentHeader,
  noHeroExperiment,
  parseHeroAssignment,
  type HeroAssignment,
} from '@/entities/landing-hero';
import { serverEnv } from '@/server/config/env';
import { visitorCookieName } from '@/server/experiments';
import { routes, sessionCookieName } from '@/shared/config';
import { proxy } from './proxy';

const visitorId = '6f1b1c1e-6a52-4a53-9d2b-0d7a3f3c1a11';

function visit(path: string, headers: Record<string, string> = {}): NextResponse {
  return proxy(new NextRequest(new URL(path, 'http://localhost:3000'), { headers }));
}

/** Next passes request headers on to the page through this response header. */
function assignmentSeenByPage(response: NextResponse): HeroAssignment {
  return parseHeroAssignment(response.headers.get(`x-middleware-request-${heroAssignmentHeader}`));
}

describe('proxy without a session cookie', () => {
  it.each([routes.terms, routes.privacy])('opens %s', (path) => {
    expect(visit(path).headers.get('location')).toBeNull();
  });

  it('sends a protected page to sign-in', () => {
    expect(visit(routes.players).headers.get('location')).toBe(
      'http://localhost:3000/sign-in?returnTo=%2Fplayers',
    );
  });
});

describe('landing page while experiments are off', () => {
  it('shows the control and sets no cookie', () => {
    const response = visit(routes.landing);

    expect(assignmentSeenByPage(response)).toEqual(noHeroExperiment);
    expect(response.cookies.getAll()).toEqual([]);
  });

  it('ignores an assignment header sent by the browser', () => {
    const forged = encodeURIComponent('{"status":"off","variant":"treatment"}');

    expect(assignmentSeenByPage(visit(routes.landing, { [heroAssignmentHeader]: forged }))).toEqual(
      noHeroExperiment,
    );
  });
});

describe('landing page while experiments are on', () => {
  beforeEach(() => {
    vi.spyOn(serverEnv, 'EXPERIMENTS_ENABLED', 'get').mockReturnValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('enrols a new visitor on the first request and remembers them in a cookie', () => {
    const response = visit(routes.landing);
    const cookie = response.cookies.get(visitorCookieName);

    expect(assignmentSeenByPage(response).status).toBe('enrolled');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });

    const nextVisit = visit(routes.landing, { cookie: `${visitorCookieName}=${cookie?.value}` });
    expect(assignmentSeenByPage(nextVisit)).toEqual(assignmentSeenByPage(response));
  });

  it('keeps the cookie of a known visitor', () => {
    const response = visit(routes.landing, { cookie: `${visitorCookieName}=${visitorId}` });

    expect(response.cookies.getAll()).toEqual([]);
  });

  it('replaces a cookie that is not a valid id', () => {
    const response = visit(routes.landing, { cookie: `${visitorCookieName}=me` });

    expect(response.cookies.get(visitorCookieName)?.value).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('leaves a preview out of the experiment', () => {
    const response = visit('/?hero=treatment');

    expect(assignmentSeenByPage(response)).toEqual({ status: 'preview', variant: 'treatment' });
    expect(response.cookies.getAll()).toEqual([]);
  });

  it('previews a variant even with a session cookie left in the browser', () => {
    const response = visit('/?hero=treatment', { cookie: `${sessionCookieName}=expired` });

    expect(assignmentSeenByPage(response).variant).toBe('treatment');
  });

  it('keeps a logged-in player out of the experiment', () => {
    const response = visit(routes.landing, { cookie: `${sessionCookieName}=token` });

    expect(assignmentSeenByPage(response)).toEqual(noHeroExperiment);
    expect(response.cookies.getAll()).toEqual([]);
  });

  it('does nothing on other pages', () => {
    const response = visit(routes.terms);

    expect(response.headers.has(`x-middleware-request-${heroAssignmentHeader}`)).toBe(false);
    expect(response.cookies.getAll()).toEqual([]);
  });
});
