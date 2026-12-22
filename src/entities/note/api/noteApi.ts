import { z } from 'zod';
import { apiFetch } from '@/shared/api';
import { apiRoutes } from '@/shared/config';
import type { IsoDate } from '@/shared/lib';
import { noteSchema, type Note } from '../model/note';

export const noteApi = {
  list: (): Promise<readonly Note[]> => apiFetch(apiRoutes.notes, { schema: z.array(noteSchema) }),
  save: (date: IsoDate, text: string): Promise<Note> =>
    apiFetch(apiRoutes.note(date), { method: 'PUT', body: { text }, schema: noteSchema }),
  remove: (date: IsoDate): Promise<undefined> =>
    apiFetch(apiRoutes.note(date), { method: 'DELETE', schema: z.undefined() }),
};
