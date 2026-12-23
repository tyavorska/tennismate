---
paths:
  - 'src/entities/conversation/**'
  - 'src/features/inbox/**'
  - 'src/server/conversations/**'
  - 'src/server/realtime/**'
  - 'src/app/api/conversations/**'
  - 'src/app/providers/RealtimeProvider.tsx'
  - 'src/shared/hooks/useSocket.ts'
  - 'scripts/realtime.ts'
---

# Messaging

The design (rooms, acknowledgements, reconnect, Redis) is in the `realtime-messaging` skill. This
file says what is built and the decisions that hold the code together.

## What it does

- **Instant messages.** A message goes over the socket (`message:send`), is saved, then pushed
  (`message:new`) to every open tab of the recipient and to the sender's other tabs. The sender's
  tab gets it as the acknowledgement. Route Handlers serve only history: the conversation list, the
  messages of one conversation, and mark as read.
- **No duplicates.** Every send carries a `clientMessageId`. Sending it again returns the message
  already saved. The thread keeps the id of a failed send, so Retry never double-posts.
- **Unread.** Counted per conversation from a read position (`last_read_message_id`), never stored
  as a flag. Opening a conversation marks it read.
- **After a reconnect** the client asks for the messages after the last one it has
  (`?after=<id>`), refreshes the list and the calendar, and reloads any thread that holds a pending
  invite or a confirmed game that has not started, because an answer or a cancel given meanwhile
  changes an older message. It never trusts the socket buffer.
- **Online status.** The realtime process counts open sockets per player, so a player is online
  until the last tab closes. It is told only to people who share a conversation with them. It lives
  in memory, so REST cannot know it. The client keeps it in the query cache (`presenceQueries`).
- **Game invites.** "Propose a court" sends a message that carries a real court of the city, a day,
  a time and a length (60, 90 or 120 minutes). It shows in the thread as a card with the time
  range. The other player accepts or declines, the proposer can cancel. Accepting creates the game (the proposer hosts, the other player takes the one spot),
  so it appears in both calendars, and writes the reply "Accepted! See you on court" into the chat.
  The plan above the thread is the next game both players are in, with its time range: a game
  agreed in the chat or an open game. Two players of a doubles game may have no conversation yet to
  ask, so the calendar's Message button passes its game along (`open({ player, plan })`). Either
  player can cancel a confirmed game before it starts, with an optional reason of up to 30
  characters.

- **Open games.** Joining or leaving someone's open game sends the host a chat message in the
  player's name ("I joined your game: Tue 3 Nov · 18:30–20:00 at Park Jordana"). When the host
  removes a game that others joined, or deletes their account, everyone in it gets "Game
  cancelled: …". The text names the game, because one chat can cover several.

## Decisions

- **Messages from the web process wait in `message_deliveries`.** A Route Handler cannot reach a
  socket, so `postFor` (`server/messages`) saves the message and a queue row in the caller's
  transaction. The realtime process looks every second, pushes `message:new` and `games:changed` to
  both players, and removes the row, also when a push fails, so one bad row cannot hold up the rest.
  `games:changed` makes the client reload games, calendar and threads. A message sent over the
  socket is pushed at once and never queued.
- **An automatic message does not move the read position** of the player it is sent for. They may
  not have opened the chat, so what the other player wrote stays unread.

- **Order by `rowid`, not by time and id.** Message ids are random and two messages can share a
  millisecond, so ordering by `(created_at, id)` would skip a message in unread counts and in
  `after=` cursors. Use the table's `rowid`, which grows with every insert.
- **One conversation per pair**, stored `user_a < user_b` with a `UNIQUE` constraint. It is created
  with the first message, never when a chat is opened. A chat with someone who has no conversation
  yet is addressed by their id.
- **The game exists only after acceptance.** A pending, declined or cancelled invite is a row in
  `game_invites` and nothing else, so no game list or calendar can show it. An accepted game is a
  normal `games` row that `game_invites.game_id` points at. That row is hidden from the open games
  and from other players, and `joinGame`, `leaveGame` and `deleteGame` answer `notFound` for it.
  Cancelling it (`invite:respond` with `cancelGame`) sets `games.cancelled_at` and `cancelled_by`
  and the invite to `cancelled`; the row is never deleted. Calendar, open-game and clash queries
  filter `games.cancelled_at IS NULL`. The card tells a cancelled game from a withdrawn invite by
  `gameCancelledAt`. The other player gets a `notifications` row (an outbox for email, nothing
  reads it yet) and a "Game cancelled" message from the canceller ("Game cancelled: <reason>" when
  a reason is given). Cancelling again changes nothing; a game that has started or an invite never
  accepted answers `conflict`.
- **Answering an invite goes over the socket** (`invite:respond`), like sending, because Route
  Handlers cannot reach the socket process. Both players receive `invite:updated` and the reply
  with `message:new`. An answer repeated changes nothing; answering a closed invite, or accepting
  after the start time, answers `conflict`. Only the invitee accepts or declines and only the
  proposer cancels (`forbidden` otherwise). A stranger or another city gets `notFound`.
- **Clashes.** Accepting answers `conflict`, naming the game, when the player accepting already has
  a game (hosted or joined, in their city) that overlaps; games may follow each other with no gap.
  The proposer's games are never checked at accept time, so their schedule is not shown to anyone.
  The invite form warns the proposer about their own clash (`GET /api/me/clashes`) and still sends.
- **`expired` is never stored.** A pending invite whose time has passed is read as expired.
- **Same city only.** The recipient must be in the sender's city, and a conversation whose other
  player has moved cities disappears from both lists. Both answer `notFound`.
- **A deleted account stays as a tombstone.** Deleting removes the profile, hosted games, saved
  players, calendar notes and sessions, and cancels open invites, but keeps the `users` row
  (`deleted_at`, no email, hash `!`) so conversations keep their history. A confirmed game still to
  be played is cancelled like any other: it leaves the other player's calendar and frees the time,
  and they get the "Game cancelled" message. The card names nobody (`cancelled_by` is empty). In
  someone else's open game only their spot goes, and the host is told. The
  partner is shown as "Deleted player" (`partner.isDeleted`), the thread says so, and sending is off
  in the UI. The server refuses a send to a deleted account with `conflict`, and a conversation with
  one stays visible without a city check. A tab that is still open is closed with its session.
- **A bad send answers on the acknowledgement**, as `{ ok: false, problem }` with a `Problem` from
  `shared/api`. It never throws into the socket. A send over the rate limit answers `rateLimited`.
- **Every payload is parsed with Zod on both sides.** Schemas live in
  `entities/conversation/model/events.ts`. The server drops a send without a callback.
- **The process authenticates the handshake** with the session cookie, through
  `findUserBySessionToken` (no `cookies()` outside Next). A player without a city cannot connect.
- **A socket ends with its session.** Signing out, a new password and deleting the account happen
  in the web process, which cannot reach a socket. So the realtime process looks the session up
  again before every request and every delivery (`tabsOf`), and every 30 s for idle tabs. Send to a
  player only through `tabsOf`, never with `io.to` directly. The client connects again after the
  server closes it, is refused, clears its query cache and goes to sign-in.
- **Two processes share one SQLite file**, so the connection sets `busy_timeout`. The realtime
  process runs under `scripts/tsconfig.realtime.json`, which maps `server-only` to an empty module.
  Do not run it with `--conditions=react-server`: it breaks TanStack Query.
- **The socket is created once per tab** in `app/providers/RealtimeProvider.tsx` and read through
  `useSocket` from `shared/hooks`. Events update the query cache with `setQueryData`. Never copy
  conversations into `useState`.
- **Presence is in memory**, so it does not survive a restart and works for one realtime process.
  A second instance needs the Redis adapter, with presence in Redis and a short TTL.

## Errors

The general rules are in `backend.md` and `frontend.md` ("Errors"). Specific to chat:

- A send that fails keeps the text, and Retry reuses the `clientMessageId`.
- A failed invite answer (accept, decline, cancel) shows on the card it is about, not at the
  bottom of the chat, so it never looks like it belongs to something else.
- Sends and invite answers retry on their own (3 attempts, 1 s then 2 s, or the `retryAfterSeconds`
  of a rate limit), registered in `registerConversationMutations`, which `QueryProvider` calls. The
  thread says "Trying again…" meanwhile.
- A refused handshake sends the player to `/sign-in?returnTo=` (`RealtimeProvider`). Other
  connection errors are left to the socket to retry.
- Not built yet: a `Toast` for a failed mark-as-read, and a global redirect for a REST call
  answered 401 (a blanket one would loop, because sign-in answers a wrong password with
  `unauthenticated`).

## Rules

- Never return an email or coordinates in a conversation. A partner is `id`, `name`, `initials`
  and a subtitle.
- A change to the messages tables goes in a new migration. Test it from the previous schema.
- Server tests cover the failure branches: a stranger, another city, a repeated send, a bad cursor.
- UI tests cover each failure kind of a send, the retries (works on the second try, gives up after
  three, no retry for a missing item), a failed first load, a failed refresh, and pressing Send
  twice.
- The socket integration test (`server/realtime/realtimeServer.test.ts`) must pass before merging
  a change to events or presence.
- UI tests use `TestRealtime` and `createTestSocket` from `@/shared/testing`, which answer sends
  without a server.
- Never show made-up players. See "No invented people" in `docs/roadmap.md`.
