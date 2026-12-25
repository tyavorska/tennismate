import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { conversationQueries } from '@/entities/conversation';
import { openGameApi, openGameQueries, type Participation } from '@/entities/player';
import { calendarQueries, clashQueries } from '@/entities/game';
import type { ApiError } from '@/shared/api';

type JoinChange = Readonly<{ id: string; joined: boolean }>;

/** Joins or leaves a game, and stays pending until a calendar on screen shows the change. */
export function useToggleJoin(): UseMutationResult<Participation, ApiError, JoinChange> {
  const queryClient = useQueryClient();
  const { queryKey } = openGameQueries.list();

  return useMutation<Participation, ApiError, JoinChange>({
    mutationFn: ({ id, joined }) => (joined ? openGameApi.join(id) : openGameApi.leave(id)),
    onSuccess: (participation) => {
      queryClient.setQueryData(queryKey, (current) =>
        current?.map((game) =>
          game.id === participation.id ? { ...game, ...participation } : game,
        ),
      );
      void queryClient.invalidateQueries(clashQueries.all());
      // A chat with someone in the game shows it at the top.
      void queryClient.invalidateQueries(conversationQueries.list());
      return queryClient.invalidateQueries(calendarQueries.all());
    },
    // A full or removed game is stale in both lists, so fetch the real state.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries(calendarQueries.all());
      void queryClient.invalidateQueries(conversationQueries.list());
    },
  });
}
