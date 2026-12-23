import { NextResponse, type NextRequest } from 'next/server';
import {
  heroAssignmentHeader,
  heroPreviewParam,
  heroVariantSchema,
  noHeroExperiment,
  serializeHeroAssignment,
  type HeroAssignment,
} from '@/entities/landing-hero';
import { serverEnv } from '@/server/config/env';
import {
  assignHero,
  readVisitorId,
  visitorCookieMaxAgeSeconds,
  visitorCookieName,
} from '@/server/experiments';
import { protectedPaths, routes, sessionCookieName } from '@/shared/config';

// The page reads the variant from this header, so the first visit works before the cookie exists.
function renderHero(request: NextRequest, assignment: HeroAssignment): NextResponse {
  const headers = new Headers(request.headers);
  headers.set(heroAssignmentHeader, serializeHeroAssignment(assignment));
  return NextResponse.next({ request: { headers } });
}

/** Picks the landing hero before anything renders, so the browser only ever receives one version. */
function landing(request: NextRequest, hasSession: boolean): NextResponse {
  const preview = heroVariantSchema.safeParse(request.nextUrl.searchParams.get(heroPreviewParam));
  if (preview.success) return renderHero(request, { status: 'preview', variant: preview.data });
  // The page sends logged-in players on, so they are not part of the test.
  if (!serverEnv.EXPERIMENTS_ENABLED || hasSession) return renderHero(request, noHeroExperiment);

  const knownId = readVisitorId(request.cookies.get(visitorCookieName)?.value);
  const visitorId = knownId ?? crypto.randomUUID();
  const assignment = assignHero(visitorId);
  const response = renderHero(request, assignment);
  if (knownId === undefined && assignment.status === 'enrolled') {
    response.cookies.set(visitorCookieName, visitorId, {
      httpOnly: true,
      secure: serverEnv.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: visitorCookieMaxAgeSeconds,
    });
  }
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  // Only checks that a cookie exists. getCurrentUser decides whether it is valid.
  const hasSession = request.cookies.has(sessionCookieName);
  if (pathname === routes.landing) return landing(request, hasSession);

  const isProtected = protectedPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  if (!isProtected || hasSession) return NextResponse.next();

  const signInUrl = new URL(routes.signIn, request.nextUrl);
  signInUrl.searchParams.set('returnTo', `${pathname}${search}`);
  return NextResponse.redirect(signInUrl);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
