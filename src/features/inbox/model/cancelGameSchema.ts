import { z } from 'zod';
import { cancelReasonSchema } from '@/entities/conversation';

export const cancelGameSchema = z.object({ reason: cancelReasonSchema });

export type CancelGameInput = z.input<typeof cancelGameSchema>;

export const cancelGameDefaults = { reason: '' } satisfies CancelGameInput;
