import type { z } from 'zod';
import { changePasswordRequestSchema } from '@/entities/user';

export const changePasswordSchema = changePasswordRequestSchema;

export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const changePasswordDefaults = {
  currentPassword: '',
  newPassword: '',
} satisfies ChangePasswordInput;
