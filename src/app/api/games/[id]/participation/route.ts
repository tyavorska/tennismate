import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Participation } from '@/entities/player';
import type { User } from '@/entities/user';
import { checkRateLimit } from '@/server/auth';
import { joinGame, leaveGame } from '@/server/games';
import { handleAuthed, parseInput, problem } from '@/server/http';

const maxChangesPerMinute = 10;

/** Every join and leave sends the host a message, so a player cannot keep switching. */
function changeParticipation(user: User, change: () => Participation): NextResponse {
  const limit = checkRateLimit(`participation:${user.id}`, Date.now(), maxChangesPerMinute);
  if (!limit.allowed) {
    return problem('rateLimited', {
      message: 'You joined or left too many games. Try again in a minute.',
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }
  return NextResponse.json<Participation>(change());
}

export async function PUT(
  _request: Request,
  context: RouteContext<'/api/games/[id]/participation'>,
): Promise<NextResponse> {
  const { id } = await context.params;
  return handleAuthed('games.join', (user) =>
    changeParticipation(user, () => joinGame(user, parseInput(z.uuid(), id))),
  );
}

export async function DELETE(
  _request: Request,
  context: RouteContext<'/api/games/[id]/participation'>,
): Promise<NextResponse> {
  const { id } = await context.params;
  return handleAuthed('games.leave', (user) =>
    changeParticipation(user, () => leaveGame(user, parseInput(z.uuid(), id))),
  );
}
