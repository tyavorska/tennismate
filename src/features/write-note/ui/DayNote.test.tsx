import type { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { maxNoteLength, noteQueries, type Note } from '@/entities/note';
import { errorPolicy } from '@/shared/api';
import { isoDateSchema } from '@/shared/lib';
import { createTestQueryClient, renderWithQuery } from '@/shared/testing';
import { DayNote } from './DayNote';

const monday = isoDateSchema.parse('2026-11-02');
const restring: Note = { date: monday, text: 'Restring racket' };

afterEach(() => vi.unstubAllGlobals());

function respondWith(answer: () => Response | Promise<Response>): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => answer());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function serverError(): Response {
  return Response.json(
    { kind: 'server', requestId: 'abcdef1234' },
    { status: errorPolicy.server.status },
  );
}

function CalendarStandIn() {
  const [draft, setDraft] = useState<string>();
  return <DayNote date={monday} draft={draft} onDraftChange={setDraft} />;
}

function renderNote(
  notes?: readonly Note[],
  client: QueryClient = createTestQueryClient(),
): ReturnType<typeof userEvent.setup> {
  if (notes !== undefined) client.setQueryData(noteQueries.list().queryKey, notes);
  renderWithQuery(<CalendarStandIn />, client);
  return userEvent.setup();
}

function field(): HTMLElement {
  return screen.getByRole('textbox', { name: 'My note' });
}

function saveButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Save note' });
}

describe('DayNote', () => {
  describe('saving', () => {
    it('sends the note for the day and says when it is saved', async () => {
      const fetchMock = respondWith(() => Response.json(restring));
      const user = renderNote([]);

      await user.type(field(), ' Restring racket ');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
      await user.click(saveButton());

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(screen.queryByText('Not saved yet')).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        '/api/me/notes/2026-11-02',
        expect.objectContaining({ method: 'PUT', body: '{"text":"Restring racket"}' }),
      );
      expect(field()).toHaveValue('Restring racket');
    });

    it('removes the note when you clear it, and keeps focus in the field', async () => {
      const fetchMock = respondWith(() => new Response(null, { status: 204 }));
      const user = renderNote([restring]);

      await user.clear(field());
      await user.click(saveButton());

      expect(await screen.findByText('Note removed.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        '/api/me/notes/2026-11-02',
        expect.objectContaining({ method: 'DELETE' }),
      );
      expect(field()).toHaveFocus();
      expect(saveButton()).toBeDisabled();
    });

    it('sends once when you press twice', async () => {
      const answer = Promise.withResolvers<Response>();
      const fetchMock = respondWith(() => answer.promise);
      const user = renderNote([]);
      await user.type(field(), 'Restring racket');

      await user.dblClick(saveButton());
      await user.click(screen.getByRole('button', { name: /Saving…/ }));
      answer.resolve(Response.json(restring));

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('keeps what you typed when saving fails, and saves it on the next try', async () => {
      respondWith(serverError);
      const user = renderNote([]);
      await user.type(field(), 'Restring racket');

      await user.click(saveButton());

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(`Your note was not saved. ${errorPolicy.server.message}`);
      expect(alert).toHaveTextContent('Reference: abcdef12');
      expect(field()).toHaveValue('Restring racket');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();

      respondWith(() => Response.json(restring));
      await user.click(saveButton());

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('does not send a note that is too long, and says so', async () => {
      const fetchMock = respondWith(() => Response.json(restring));
      const user = renderNote([{ date: monday, text: 'a'.repeat(maxNoteLength) }]);

      await user.type(field(), 'b');
      await user.click(saveButton());

      expect(field()).toHaveAccessibleDescription(
        `Keep the note to ${maxNoteLength} characters or fewer.`,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('loading', () => {
    it('shows no field until the notes are here, so a note is never overwritten unseen', async () => {
      const answer = Promise.withResolvers<Response>();
      respondWith(() => answer.promise);
      renderNote();

      expect(screen.getByText('Loading your note…')).toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      answer.resolve(Response.json([restring]));

      expect(await screen.findByRole('textbox')).toHaveValue('Restring racket');
    });

    it('offers a retry instead of an empty field when the notes fail to load', async () => {
      respondWith(serverError);
      const user = renderNote();

      expect(await screen.findByText('Your notes did not load')).toBeInTheDocument();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      respondWith(() => Response.json([restring]));
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByRole('textbox')).toHaveValue('Restring racket');
    });

    it('keeps the note and what you typed when a refresh fails', async () => {
      respondWith(serverError);
      const client = createTestQueryClient();
      const user = renderNote([restring], client);
      await user.type(field(), ' today');

      void client.invalidateQueries(noteQueries.list());

      expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(field()).toHaveValue('Restring racket today');
    });

    it('keeps the saved note when an older list arrives after it', async () => {
      const oldList = Promise.withResolvers<Response>();
      const client = createTestQueryClient();
      const user = renderNote([], client);
      respondWith(() => oldList.promise);
      void client.invalidateQueries(noteQueries.list());
      respondWith(() => Response.json(restring));

      await user.type(field(), 'Restring racket');
      await user.click(saveButton());
      await screen.findByText('Note saved.');
      oldList.resolve(Response.json([]));

      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(field()).toHaveValue('Restring racket');
    });
  });
});
