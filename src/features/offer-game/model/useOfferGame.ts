import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { conversationQueries } from '@/entities/conversation';
import { calendarQueries, clashQueries } from '@/entities/game';
import { openGameApi, openGameQueries, type NewGame, type OpenGame } from '@/entities/player';
import type { ApiError } from '@/shared/api';

export function useOfferGame(): UseMutationResult<OpenGame, ApiError, NewGame> {
  const queryClient = useQueryClient();

  return useMutation<OpenGame, ApiError, NewGame>({
    mutationFn: openGameApi.create,
    onSuccess: (game) => {
      // A list that was never loaded stays empty, or this one game would look like the whole list.
      queryClient.setQueryData(
        openGameQueries.list().queryKey,
        (current) => current && [game, ...current],
      );
      void queryClient.invalidateQueries(calendarQueries.all());
      void queryClient.invalidateQueries(clashQueries.all());
    },
  });
}

/** Removes a game you host, and stays pending until a calendar on screen shows the change. */
export function useRemoveGame(): UseMutationResult<undefined, ApiError, string> {
  const queryClient = useQueryClient();
  const { queryKey } = openGameQueries.list();

  return useMutation<undefined, ApiError, string>({
    mutationFn: openGameApi.remove,
    onSuccess: (_result, id) => {
      queryClient.setQueryData(queryKey, (current) => current?.filter((game) => game.id !== id));
      void queryClient.invalidateQueries(clashQueries.all());
      void queryClient.invalidateQueries(conversationQueries.list());
      return queryClient.invalidateQueries(calendarQueries.all());
    },
    // Both lists are stale when the game is already gone. Not returned, so the failure shows at once.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries(calendarQueries.all());
    },
  });
}
