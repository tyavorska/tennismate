'use client';

import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import type { ApiError } from '@/shared/api';
import { changePassword } from '../api/changePasswordApi';
import type { ChangePasswordInput } from './changePasswordSchema';

export function useChangePassword(): UseMutationResult<undefined, ApiError, ChangePasswordInput> {
  return useMutation<undefined, ApiError, ChangePasswordInput>({ mutationFn: changePassword });
}
