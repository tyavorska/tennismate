import { apiFetch } from '@/shared/api';
import { apiRoutes } from '@/shared/config';
import { clashResultSchema, type ClashCheck, type ClashResult } from '../model/clash';

export const clashApi = {
  check: ({ date, time, durationMinutes }: ClashCheck): Promise<ClashResult> =>
    apiFetch(
      `${apiRoutes.myClashes}?${new URLSearchParams({ date, time, durationMinutes: String(durationMinutes) })}`,
      { schema: clashResultSchema },
    ),
};
