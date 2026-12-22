import { NextResponse } from 'next/server';
import type { Note } from '@/entities/note';
import { handleAuthed } from '@/server/http';
import { listNotes } from '@/server/notes';

export function GET(): Promise<NextResponse> {
  return handleAuthed('notes.list', (user) => NextResponse.json<readonly Note[]>(listNotes(user)));
}
