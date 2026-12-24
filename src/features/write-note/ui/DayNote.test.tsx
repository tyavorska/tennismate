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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

function CalendarStandIn({ initialDraft }: { initialDraft?: string }) {
  const [draft, setDraft] = useState(initialDraft);
  return <DayNote date={monday} draft={draft} onDraftChange={setDraft} />;
}

function renderNote(
  notes?: readonly Note[],
  client: QueryClient = createTestQueryClient(),
  draft?: string,
): ReturnType<typeof userEvent.setup> {
  if (notes !== undefined) client.setQueryData(noteQueries.list().queryKey, notes);
  renderWithQuery(<CalendarStandIn initialDraft={draft} />, client);
  return userEvent.setup();
}

function field(): HTMLElement {
  return screen.getByRole('textbox', { name: 'My note' });
}

function saveButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Save note' });
}

function trigger(name: string | RegExp = 'Add a note'): HTMLElement {
  return screen.getByRole('button', { name });
}

describe('DayNote', () => {
  describe('opening and closing', () => {
    it('is one line until you open it, and then you can type at once', async () => {
      const user = renderNote([]);
      expect(trigger()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      await user.click(trigger());

      expect(trigger('My note')).toHaveAttribute('aria-expanded', 'true');
      expect(field()).toHaveFocus();
    });

    it.each([
      ['Enter', '{Enter}'],
      ['Space', ' '],
    ])('leaves the note empty when you open it with %s', async (_name, key) => {
      // On a Mac, React Aria lets Enter through to whatever has focus.
      vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
      const user = renderNote([]);

      await user.tab();
      await user.keyboard(key);

      expect(field()).toHaveFocus();
      expect(field()).toHaveValue('');
    });

    it('shows a saved note in the closed line, and leaves focus there when you open it', async () => {
      const user = renderNote([restring]);
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      await user.click(trigger('My note Restring racket'));

      expect(field()).toHaveValue('Restring racket');
      expect(trigger('My note')).toHaveFocus();
    });

    it('says in the closed line that the text is not saved yet', async () => {
      const user = renderNote([]);
      await user.click(trigger());
      await user.type(field(), 'Restring racket');

      await user.click(trigger('My note'));

      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(trigger('My note Restring racket Not saved yet')).toBeInTheDocument();
    });

    it('stays open when you change the text back to the saved note', async () => {
      const user = renderNote([restring], createTestQueryClient(), 'Restring rackets');
      expect(field()).toHaveValue('Restring rackets');

      await user.type(field(), '{Backspace}');

      expect(field()).toHaveValue('Restring racket');
      expect(field()).toHaveFocus();
    });
  });

  describe('saving', () => {
    it('sends the note for the day and says when it is saved', async () => {
      const fetchMock = respondWith(() => Response.json(restring));
      const user = renderNote([]);

      await user.click(trigger());
      await user.type(field(), ' Restring racket ');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
      await user.click(saveButton());

      expect(await screen.findByText('Note saved.')).toBeInTheDocument();
      expect(screen.queryByText('Not saved yet')).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        '/api/me/notes/2026-11-02',
        expect.objectContaining({ method: 'PUT', body: '{"text":"Restring racket"}' }),
      );
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
      expect(trigger('My note Restring racket')).toHaveFocus();
    });

    it('removes the note when you clear it, and moves focus to the closed line', async () => {
      const fetchMock = respondWith(() => new Response(null, { status: 204 }));
      const user = renderNote([restring]);

      await user.click(trigger(/My note/));
      await user.clear(field());
      await user.click(saveButton());

      expect(await screen.findByText('Note removed.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        '/api/me/notes/2026-11-02',
        expect.objectContaining({ method: 'DELETE' }),
      );
      expect(trigger()).toHaveFocus();
    });

    it('sends once when you press twice', async () => {
      const answer = Promise.withResolvers<Response>();
      const fetchMock = respondWith(() => answer.promise);
      const user = renderNote([]);
      await user.click(trigger());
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
      await user.click(trigger());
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

    it('opens again to say why saving failed when you closed it meanwhile', async () => {
      const answer = Promise.withResolvers<Response>();
      respondWith(() => answer.promise);
      const user = renderNote([]);
      await user.click(trigger());
      await user.type(field(), 'Restring racket');
      await user.click(saveButton());
      await user.click(trigger('My note'));

      answer.resolve(serverError());

      expect(await screen.findByRole('alert')).toHaveTextContent('Your note was not saved.');
      expect(field()).toHaveValue('Restring racket');
    });

    it('does not send a note that is too long, and says so', async () => {
      const fetchMock = respondWith(() => Response.json(restring));
      const user = renderNote([{ date: monday, text: 'a'.repeat(maxNoteLength) }]);

      await user.click(trigger(/My note/));
      await user.type(field(), 'b');
      await user.click(saveButton());

      expect(field()).toHaveAccessibleDescription(
        `Keep the note to ${maxNoteLength} characters or fewer.`,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('loading', () => {
    it('offers nothing to open until the notes are here, so a note is never overwritten unseen', async () => {
      const answer = Promise.withResolvers<Response>();
      respondWith(() => answer.promise);
      renderNote();

      expect(screen.getByText('Loading your note…')).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();

      answer.resolve(Response.json([restring]));

      expect(
        await screen.findByRole('button', { name: 'My note Restring racket' }),
      ).toBeInTheDocument();
    });

    it('offers a retry instead of an empty note when the notes fail to load', async () => {
      respondWith(serverError);
      const user = renderNote();

      expect(await screen.findByText('Your notes did not load')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add a note' })).not.toBeInTheDocument();

      respondWith(() => Response.json([restring]));
      await user.click(screen.getByRole('button', { name: 'Try again' }));

      expect(
        await screen.findByRole('button', { name: 'My note Restring racket' }),
      ).toBeInTheDocument();
    });

    it('keeps the note and what you typed when a refresh fails', async () => {
      respondWith(serverError);
      const client = createTestQueryClient();
      const user = renderNote([restring], client);
      await user.click(trigger(/My note/));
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

      await user.click(trigger());
      await user.type(field(), 'Restring racket');
      await user.click(saveButton());
      await screen.findByText('Note saved.');
      oldList.resolve(Response.json([]));

      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(trigger('My note Restring racket')).toBeInTheDocument();
    });
  });
});
