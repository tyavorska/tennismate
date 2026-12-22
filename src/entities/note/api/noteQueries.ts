import { queryOptions } from '@tanstack/react-query';
import { noteApi } from './noteApi';

export const noteQueries = {
  /** Every note, because the selected day can lie outside the weeks the calendar shows. */
  list: () =>
    queryOptions({
      queryKey: ['notes', 'list'] as const,
      queryFn: () => noteApi.list(),
    }),
};
