import { NextResponse } from 'next/server';
import { clashCheckSchema, type ClashResult } from '@/entities/game';
import { findViewerClash } from '@/server/games';
import { handleAuthed, parseInput } from '@/server/http';

/** Which of the viewer's own games, if any, overlaps a time they are thinking of proposing. */
export function GET(request: Request): Promise<NextResponse> {
  return handleAuthed('clashes.check', (user) => {
    const check = parseInput(
      clashCheckSchema,
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return NextResponse.json<ClashResult>({ clash: findViewerClash(user, check) ?? null });
  });
}
