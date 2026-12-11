import { z } from 'zod';

export default interface SearchRecord {
  id: string | null;

  entity_id: string | null;

  item: string | null;

  documents: string[] | null;

  note: string | null;

  author: string | null;

  created_at: string | null;

  register_case: string | null;

  register: string | null;

  searched_on: string | null;

  query: string | null;
}

export const searchRecord = z.object({
  id: z.uuid().nullable(),
  entity_id: z.uuid().nullable(),
  item: z.string().nullable(),
  documents: z.string().array().nullable(),
  note: z.string().nullable(),
  author: z.string().nullable(),
  created_at: z.string().nullable(),
  register_case: z.string().nullable(),
  register: z.string().nullable(),
  searched_on: z.string().nullable(),
  query: z.string().nullable(),
});
