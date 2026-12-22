import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { noteApi, noteQueries, type Note } from '@/entities/note';
import type { ApiError } from '@/shared/api';
import type { IsoDate } from '@/shared/lib';

type NoteChange = Readonly<{ date: IsoDate; text: string }>;

/** Saves the note for a day, or removes it when the text is empty. */
export function useSaveNote(): UseMutationResult<Note | undefined, ApiError, NoteChange> {
  const queryClient = useQueryClient();
  const { queryKey } = noteQueries.list();

  return useMutation<Note | undefined, ApiError, NoteChange>({
    mutationFn: ({ date, text }) => (text === '' ? noteApi.remove(date) : noteApi.save(date, text)),
    onSuccess: async (saved, { date }) => {
      // A list requested before the save would put the old text back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, (current) =>
        current?.filter((note) => note.date !== date).concat(saved ?? []),
      );
    },
  });
}
