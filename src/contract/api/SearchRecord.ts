import { z } from 'zod';

export default interface SearchRecord {
  id: string | null;

  entity_id: string | null;

  item: string | null;

  documents: string[] | null;

  note: string | null;

  author: string | null;

  created_at: string | null;
}

export const searchRecord = z.object({
  id: z.uuid().nullable(),
  entity_id: z.uuid().nullable(),
  item: z.string().nullable(),
  documents: z.string().array().nullable(),
  note: z.string().nullable(),
  author: z.string().nullable(),
  created_at: z.string().nullable(),
});
