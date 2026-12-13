import { queryOptions } from '@tanstack/react-query';
import type { ClashCheck } from '../model/clash';
import { clashApi } from './clashApi';

export const clashQueries = {
  all: () => ({ queryKey: ['clashes'] as const }),
  check: (check: ClashCheck) =>
    queryOptions({
      queryKey: ['clashes', check.date, check.time, check.durationMinutes] as const,
      queryFn: () => clashApi.check(check),
    }),
};
