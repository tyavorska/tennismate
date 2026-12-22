---
name: testing-patterns
description: Worked patterns for writing Vitest tests in Let (TennisMate). Use when writing, fixing or extending a test, adding coverage for a component, hook, Route Handler, server function, migration or socket flow, reproducing a bug with a failing test, or when the user asks "how do I test this?" or "add tests". Points at real test files to copy from.
---

# Testing patterns

The rules are in `.claude/rules/testing.md` (client) and the "Tests for backend code" section of
`.claude/rules/backend.md` (server). Read them first. This skill does not repeat them; it shows
which existing test to copy for each kind of code.

Run one file with `npx vitest run path/to/file.test.ts`, everything with `npm test`.

## Pick the pattern

| You are testing                              | Copy from                                                         |
| -------------------------------------------- | ----------------------------------------------------------------- |
| A component that fetches with TanStack Query | `src/features/inbox/ui/ClashWarning.test.tsx`                     |
| A form (React Hook Form + Zod)               | `src/features/sign-up/ui/SignUpForm.test.tsx`                     |
| A component that sends over the socket       | `src/widgets/app-shell/ui/AppShell.test.tsx`                      |
| A page that combines queries and realtime    | `src/widgets/player-finder/ui/PlayerFinder.test.tsx`              |
| A server function (SQL, domain errors)       | `src/server/players/players.test.ts`                              |
| City isolation                               | `src/server/conversations/conversations.test.ts` ("another city") |
| A migration                                  | `src/server/db/migrate.test.ts`                                   |
| The realtime server                          | `src/server/realtime/realtimeServer.test.ts`                      |

## Client components

```tsx
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestQueryClient, renderWithQuery } from '@/shared/testing';

afterEach(() => vi.unstubAllGlobals());

function respondWith(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
```

- `createTestQueryClient()` never retries and never refetches, so a failed request shows its error
  at once. Seed data with `client.setQueryData(key, value)` before `renderWithQuery(ui, client)`.
- Assert on the request too: `fetchMock.mock.calls[0]?.[0]` is the URL.
- For each request, test both the success and the failure: `respondWith(Response.json({...},
{ status: 500 }))` and the message the user sees.
- Wait with `findBy…` for async UI. Do not wrap things in `waitFor` that a `findBy` already does.

## Realtime on the client

Wrap the component in `<TestRealtime socket={createTestSocket({ onSend })}>` from
`@/shared/testing`. The socket never connects. `onSend(payload, acknowledge, timeOut)` plays the
server: call `acknowledge(reply)` for a success or an error reply, `timeOut()` for a timeout, or
neither to keep it pending.

## Server code

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addCity } from '../testing/cities';
import { createPlayer } from '../testing/players';
```

- The database is in memory and shared across a file, so give every user a unique email (the
  existing tests use helpers like `newEmail('ana')` or distinct literals).
- `createPlayer(email, cityId?)` makes an account with a profile in Kraków unless a city is given.
  `addCity(slug)` adds a city with a district and a court and returns `{ id, district, court }`.
- `createSessionToken(user)` from `server/testing/sessions.ts` gives a token for Route Handler
  tests.
- Pass `now` into time-dependent functions instead of faking timers.
- Assert on the `DomainError` kind (`'notFound'`, `'conflict'` …), not on its message text.

### City isolation: every new query gets this test

```ts
it('answers not found for a player in another city, and saves nothing', async () => {
  const viewer = await createPlayer('viewer-x@example.com');
  const gdansk = addCity('gdansk-x');
  const stranger = await createPlayer('stranger-x@example.com', gdansk.id);

  expect(kindOf(() => doThing(viewer, stranger.id))).toBe('notFound');
  // kindOf is a small local helper; copy it from conversations.test.ts. Then check nothing was written.
});
```

## Migrations

Follow `migrate.test.ts`: open a fresh `DatabaseSync(':memory:')`, run the migrations up to the
previous version, insert rows, run the new one, and check that rows and foreign keys survive. Also
test from an empty database.

## Before you finish

- The test fails without your change and passes with it.
- The failure branches are covered (see the last bullet of `rules/testing.md`).
- `npm test` passes as a whole, not only the new file.
