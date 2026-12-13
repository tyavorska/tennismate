import { z } from 'zod';
import type { ChangePasswordRequest } from '@/entities/user';
import { apiFetch } from '@/shared/api';
import { apiRoutes } from '@/shared/config';

export function changePassword(request: ChangePasswordRequest): Promise<undefined> {
  return apiFetch(apiRoutes.myPassword, { method: 'PUT', body: request, schema: z.undefined() });
}
