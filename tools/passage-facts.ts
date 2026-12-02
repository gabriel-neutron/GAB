// The accepted facts that the known-link checks use. Shared by passage-sample.ts and passage-gate.ts.

import { z } from 'zod';

export const SIZE = 150;

// The question of a fact comes from names and values of the record, never from the cited words,
// which would make the check trivial. A fixed order gives the same sample on each run. A copy of a
// cited document (the same bytes) counts as the cited document. A fact whose documents hold no
// vector cannot be found by any search, so the bar does not count it.
export const SAMPLE = `WITH fact AS (
    SELECT p.id,
           coalesce(p.payload->>'label', s.label) AS name,
           concat_ws(' ', coalesce(p.payload->>'label', s.label),
             lower(coalesce(t.label, replace(p.payload->>'type', '_', ' '))), o.label,
             (SELECT string_agg(replace(a.key, '_', ' ') || ' ' || (a.value->>'v'), ', ')
                FROM jsonb_each(p.payload->'attrs') a)) AS sentence
      FROM public.proposals p
      LEFT JOIN public.entities s ON s.id = CASE
             WHEN p.op = 'create_relation' THEN (p.payload->>'src_id')::uuid
             WHEN p.target_kind = 'entity' THEN p.target_id END
      LEFT JOIN public.entities o ON p.op = 'create_relation'
                                 AND o.id = (p.payload->>'dst_id')::uuid
      LEFT JOIN public.relation_type t ON p.op = 'create_relation' AND t.key = p.payload->>'type'
     WHERE p.status = 'accepted'
       AND (p.op IN ('create_entity', 'create_relation')
            OR (p.op = 'update_attrs' AND p.target_kind = 'entity')))
  SELECT f.name, f.sentence,
         array_agg(DISTINCT x.id::text) AS documents,
         bool_or(coalesce(d.mime, '') ~* 'csv|tab-separated') AS "table",
         bool_or(EXISTS (SELECT 1 FROM public.document_vector v
                          WHERE v.document_id = x.id
                            AND v.extractor = public.newest_text_extractor(x.id::text))) AS reachable
    FROM fact f
    JOIN public.citation c ON c.claim_id = f.id
    JOIN public.documents d ON d.id = c.doc_id
    JOIN public.documents x ON x.id = d.id OR (x.sha256 IS NOT NULL AND x.sha256 = d.sha256)
   WHERE f.name IS NOT NULL
   GROUP BY f.id, f.name, f.sentence
   ORDER BY md5(f.id::text || 'passage-sample')
   LIMIT $1::int`;

export const fact = z.object({
  name: z.string(),
  sentence: z.string(),
  documents: z.array(z.string()),
  table: z.boolean(),
  reachable: z.boolean(),
});
