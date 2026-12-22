import { NextResponse } from 'next/server';
import { noteUpdateSchema, type Note } from '@/entities/note';
import { handleAuthed, parseBody, parseInput } from '@/server/http';
import { removeNote, saveNote } from '@/server/notes';
import { isoDateSchema } from '@/shared/lib';

export async function PUT(
  request: Request,
  context: RouteContext<'/api/me/notes/[date]'>,
): Promise<NextResponse> {
  const { date } = await context.params;
  return handleAuthed('notes.save', async (user) => {
    const day = parseInput(isoDateSchema, date);
    const { text } = await parseBody(request, noteUpdateSchema);
    return NextResponse.json<Note>(saveNote(user, day, text));
  });
}

export async function DELETE(
  _request: Request,
  context: RouteContext<'/api/me/notes/[date]'>,
): Promise<NextResponse> {
  const { date } = await context.params;
  return handleAuthed('notes.remove', (user) => {
    removeNote(user, parseInput(isoDateSchema, date));
    return new NextResponse(null, { status: 204 });
  });
}
