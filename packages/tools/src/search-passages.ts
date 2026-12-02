import { z } from 'zod';

import { rowsOf } from './fields.ts';
import { ollamaEmbed, vectorText, WINDOW } from './passage-index.ts';
import { defineTool, ToolRefusal } from './tool.ts';

const MAX_PASSAGES = 30;

// A name or a short phrase is a query by words, and a phrase keeps "VTB Bank" in its order. A long
// sentence would need a rare word to match, so it goes to the search by meaning alone.
const MAX_WORDS = 6;
const MAX_NAME_LENGTH = 200;

/** The text for the search by words: the query when it is short, else the label of the entity. */
export const wordsOf = (query: string | undefined, label: string | undefined): string => {
  const held = query?.trim();
  const short =
    held !== undefined && held.length <= MAX_NAME_LENGTH && held.split(/\s+/).length <= MAX_WORDS;
  return short ? held : (label ?? '');
};

// The documents that hold up an entity: its own, those of its values, and those of its relations.
const NODE = `SELECT e.label,
         concat_ws(' ', e.label, e.attrs->'aliases'->>'v', e.attrs->'former_names'->>'v') AS words,
         ARRAY(SELECT unnest(e.sources)::text
               UNION SELECT jsonb_array_elements_text(a.value->'src') FROM jsonb_each(e.attrs) a
               UNION SELECT unnest(r.sources)::text FROM api.relation r
                      WHERE (r.src_kind = 'entity' AND r.src_id = e.id)
                         OR (r.dst_kind = 'entity' AND r.dst_id = e.id)
               UNION SELECT jsonb_array_elements_text(a.value->'src')
                       FROM api.relation r, jsonb_each(r.attrs) a
                      WHERE (r.src_kind = 'entity' AND r.src_id = e.id)
                         OR (r.dst_kind = 'entity' AND r.dst_id = e.id)) AS cited
    FROM api.entity e WHERE e.id = $1::uuid`;

// The best passage of each document in each of two lists, one by meaning and one by words, then the
// two lists fused by rank (reciprocal rank, k = 60). The words come as $5: an empty text leaves
// the list by words out. A set of text that a newer one replaced gives no passage.
export const PASSAGES = `WITH q AS (
    SELECT $1::halfvec(1024) AS v,
           CASE WHEN $5::text = '' THEN NULL ELSE phraseto_tsquery('russian', $5::text) END AS tq),
  by_meaning AS (
    SELECT DISTINCT ON (v.document_id) v.document_id, v.extractor, v.page, v.start,
           v.embedding <=> q.v AS distance
      FROM public.document_vector v, q
     WHERE NOT (v.document_id::text = ANY($2::text[]))
     ORDER BY v.document_id, distance),
  meaning AS (
    SELECT b.*, row_number() OVER (ORDER BY b.distance, b.document_id) AS rank
      FROM by_meaning b
     WHERE b.extractor = public.newest_text_extractor(b.document_id::text)
     ORDER BY b.distance, b.document_id
     LIMIT 100),
  by_words AS (
    SELECT DISTINCT ON (w.document_id) w.document_id, w.extractor, w.page, w.start,
           ts_rank_cd(w.words, q.tq) AS score
      FROM public.document_words w, q
     WHERE q.tq IS NOT NULL AND w.words @@ q.tq
       AND NOT (w.document_id::text = ANY($2::text[]))
     ORDER BY w.document_id, score DESC, w.page, w.start),
  words AS (
    SELECT b.*, row_number() OVER (ORDER BY b.score DESC, b.document_id) AS rank
      FROM by_words b
     WHERE b.extractor = public.newest_text_extractor(b.document_id::text)
     ORDER BY b.score DESC, b.document_id
     LIMIT 100),
  fused AS (
    SELECT coalesce(m.document_id, w.document_id) AS document_id,
           coalesce(m.extractor, w.extractor) AS extractor,
           coalesce(w.page, m.page) AS page, coalesce(w.start, m.start) AS start,
           coalesce(1.0 / (60 + m.rank), 0) + coalesce(1.0 / (60 + w.rank), 0) AS score
      FROM meaning m FULL JOIN words w ON w.document_id = m.document_id
     ORDER BY score DESC, document_id
     LIMIT $3::int)
  SELECT f.document_id::text AS document, d.title, d.uri AS url, f.page::int AS page,
         f.start::int AS "fromCharacter", substr(t.text, f.start + 1, $4::int) AS text,
         round((1 - (v.embedding <=> q.v))::numeric, 3)::float8 AS similarity
    FROM fused f
    CROSS JOIN q
    JOIN public.document_vector v
      ON v.document_id = f.document_id AND v.extractor = f.extractor
     AND v.page = f.page AND v.start = f.start
    JOIN public.document_text t
      ON t.document_id = f.document_id AND t.extractor = f.extractor AND t.page = f.page
    JOIN api.document d ON d.id = f.document_id
   ORDER BY f.score DESC, f.document_id`;

// A document whose newest text set the index does not hold. The length in bytes reads no text. A
// page of blanks alone counts too, which is rare.
const ABSENT = `SELECT count(*)::int AS n
    FROM public.documents d
   CROSS JOIN LATERAL (SELECT public.newest_text_extractor(d.id::text) AS extractor) e
   WHERE EXISTS (SELECT 1 FROM public.document_text t
                  WHERE t.document_id = d.id AND t.extractor = e.extractor
                    AND octet_length(t.text) > 0)
     AND NOT EXISTS (SELECT 1 FROM public.document_vector v
                      WHERE v.document_id = d.id AND v.extractor = e.extractor)`;

const node = z.strictObject({ label: z.string(), words: z.string(), cited: z.array(z.string()) });

const passage = z.strictObject({
  document: z.string(),
  title: z.string(),
  url: z.string().nullable(),
  page: z.number().int(),
  fromCharacter: z.number().int(),
  text: z.string(),
  similarity: z.number(),
});

export const searchPassages = defineTool({
  name: 'search_passages',
  description:
    'Finds the passages of the stored documents that are nearest in meaning to a sentence or to ' +
    'the names of one entity, in Russian, Ukrainian or English, also in documents that no entity ' +
    'cites. A short name or identifier also matches by its exact words, and the two lists are ' +
    'fused. Give "query", "entity", or both; "uncitedOnly" with an entity leaves out the ' +
    'documents that the entity and its relations cite. One passage comes for each document, the ' +
    'best first. A result is a lead only and no proof: a similar text or an equal name does ' +
    'not prove an identity or a link. Read the page with document_text, from "page" and ' +
    '"fromCharacter", and cite it through propose. The index holds only the head of a large CSV ' +
    'or TSV table: find_line finds an exact name or identifier in one document. "notIndexed" counts ' +
    'the documents with a text that the index does not hold yet. It changes nothing.',
  input: z
    .strictObject({
      query: z.string().trim().min(3).max(2000).optional().describe('a sentence or a name'),
      entity: z.uuid().optional().describe('the id of an entity, from search_graph'),
      uncitedOnly: z.boolean().default(false),
      limit: z.number().int().min(1).max(MAX_PASSAGES).default(10),
    })
    .refine((input) => input.query !== undefined || input.entity !== undefined, {
      error: 'give a query, an entity, or both',
    })
    .refine((input) => !input.uncitedOnly || input.entity !== undefined, {
      error: 'uncitedOnly needs an entity',
    }),
  output: z.strictObject({ passages: z.array(passage), notIndexed: z.number().int() }),
  async run(session, input, reach) {
    let query = input.query;
    let label: string | undefined;
    let excluded: string[] = [];
    if (input.entity !== undefined) {
      const [held] = await rowsOf(session, node, NODE, [input.entity]);
      if (held === undefined) throw new ToolRefusal(`the record holds no entity ${input.entity}`);
      label = held.label;
      query ??= held.words;
      if (input.uncitedOnly) excluded = held.cited;
    }
    let vector: number[] | undefined;
    try {
      [vector] = await (reach?.embed ?? ollamaEmbed)([query ?? '']);
    } catch (cause) {
      const said = cause instanceof Error ? cause.message : String(cause);
      throw new ToolRefusal(
        `the local embedding model (Ollama on this PC) does not answer: ${said}`,
      );
    }
    const passages = await rowsOf(session, passage, PASSAGES, [
      vectorText(vector ?? []),
      excluded,
      input.limit,
      WINDOW,
      wordsOf(input.query, label),
    ]);
    const [absent] = await rowsOf(session, z.strictObject({ n: z.number().int() }), ABSENT, []);
    return { passages, notIndexed: absent?.n ?? 0 };
  },
});
