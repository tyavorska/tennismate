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
      queryClient.setQueryData(openGameQueries.list().queryKey, (current = []) => [
        game,
        ...current,
      ]);
      void queryClient.invalidateQueries(calendarQueries.all());
      void queryClient.invalidateQueries(clashQueries.all());
    },
  });
}

export function useRemoveGame(): UseMutationResult<undefined, ApiError, string> {
  const queryClient = useQueryClient();
  const { queryKey } = openGameQueries.list();

  return useMutation<undefined, ApiError, string>({
    mutationFn: openGameApi.remove,
    onSuccess: (_result, id) => {
      queryClient.setQueryData(queryKey, (current = []) =>
        current.filter((game) => game.id !== id),
      );
      void queryClient.invalidateQueries(calendarQueries.all());
      void queryClient.invalidateQueries(clashQueries.all());
      void queryClient.invalidateQueries(conversationQueries.list());
    },
    // The list is stale when the game is already gone. Not returned, so the failure shows at once.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}
