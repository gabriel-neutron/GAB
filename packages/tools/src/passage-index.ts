// The index of the passages of each stored document, by their meaning. A local model gives one
// vector for each window of the text. The rows are derived: a run builds only what is absent.

import { z } from 'zod';

import { rowsOf } from './fields.ts';
import type { Session } from './tool.ts';

/** The vectors of some texts, one for each text and in their order. */
export type Embed = (texts: readonly string[]) => Promise<number[][]>;

/** The model reads Russian, Ukrainian and English, and its vectors have 1024 values. A change of
 * the model changes each vector: empty document_vector then and build the index again. */
export const EMBEDDING_MODEL = 'bge-m3';

// Origin of the numbers: decided by the panel of issue #1533, not calibrated. The known-link check
// (tools/passage-sample.ts) measures their result.
export const WINDOW = 2000;
const STEP = 1800;
// A table in CSV form can hold millions of rows of numbers. The index holds its head only, and
// find_line finds an exact row of it.
export const TABLE_CAP = 200_000;
const BATCH = 32;

const EMBED_TIMEOUT_MS = 120_000;

const answer = z.object({ embeddings: z.array(z.array(z.number())) });

/** The model of the Ollama service on this PC. */
export const ollamaEmbed: Embed = async (texts) => {
  const base = process.env['OLLAMA_URL'] ?? 'http://127.0.0.1:11434';
  const response = await fetch(`${base}/api/embed`, {
    method: 'POST',
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts }),
    signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`the embedding service answered ${response.status}: ${await response.text()}`);
  const { embeddings } = answer.parse(await response.json());
  if (embeddings.length !== texts.length)
    throw new Error(`the embedding service gave ${embeddings.length} of ${texts.length} vectors`);
  return embeddings;
};

/** A vector as PostgreSQL reads it. A halfvec keeps about four digits, so more only costs size. */
export const vectorText = (vector: readonly number[]): string =>
  `[${vector.map((value) => Math.round(value * 1e5) / 1e5).join(',')}]`;

/** The windows of one page. `start` counts code points, as substr of the database does. */
export const windowsOf = (page: string, cap = Infinity): { start: number; text: string }[] => {
  const points = Array.from(page);
  const windows: { start: number; text: string }[] = [];
  for (let start = 0; start < Math.min(points.length, cap); start += STEP) {
    const text = points.slice(start, start + WINDOW).join('');
    if (text.trim() !== '') windows.push({ start, text });
    if (start + WINDOW >= points.length) break;
  }
  return windows;
};

// A document with a readable newest text set and no vector of that set.
const PENDING = `SELECT d.id::text AS id, e.extractor,
         coalesce(lower(btrim(split_part(d.mime, ';', 1))) = 'text/csv', false) AS "table"
    FROM public.documents d
   CROSS JOIN LATERAL (SELECT public.newest_text_extractor(d.id::text) AS extractor) e
   WHERE e.extractor IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.document_vector v
                      WHERE v.document_id = d.id AND v.extractor = e.extractor)
     AND EXISTS (SELECT 1 FROM public.document_text t
                  WHERE t.document_id = d.id AND t.extractor = e.extractor AND t.text ~ '\\S')
   ORDER BY d.id`;

const UNREADABLE = `SELECT d.id::text AS id
    FROM public.documents d
   CROSS JOIN LATERAL (SELECT public.newest_text_extractor(d.id::text) AS extractor) e
   WHERE NOT EXISTS (SELECT 1 FROM public.document_text t
                      WHERE t.document_id = d.id AND t.extractor = e.extractor AND t.text ~ '\\S')
   ORDER BY d.id`;

const CAPPED = `SELECT d.id::text AS id
    FROM public.documents d
    JOIN public.document_text t
      ON t.document_id = d.id AND t.extractor = public.newest_text_extractor(d.id::text)
   WHERE lower(btrim(split_part(d.mime, ';', 1))) = 'text/csv'
   GROUP BY d.id HAVING sum(length(t.text)) > $1::int
   ORDER BY d.id`;

// One page for each read, so the memory and the time of a statement do not grow with a file.
const PAGE = `SELECT page::int AS page, text FROM public.document_text
   WHERE document_id = $1::text AND extractor = $2::text AND page > $3::int
   ORDER BY page LIMIT 1`;

const PUT = 'SELECT public.put_document_vectors($1, $2, $3::jsonb) AS n';

const pending = z.object({ id: z.string(), extractor: z.string(), table: z.boolean() });
const pageRow = z.object({ page: z.number().int(), text: z.string() });
const idRow = z.object({ id: z.string() });

const indexDocument = async (
  db: Session,
  embed: Embed,
  held: z.output<typeof pending>,
): Promise<number> => {
  const chunks: { page: number; start: number; embedding: string }[] = [];
  let room = held.table ? TABLE_CAP : Infinity;
  for (let after = 0; room > 0;) {
    const [page] = await rowsOf(db, pageRow, PAGE, [held.id, held.extractor, after]);
    if (page === undefined) break;
    after = page.page;
    const windows = windowsOf(page.text, room);
    if (held.table) room -= Array.from(page.text).length;
    for (let at = 0; at < windows.length; at += BATCH) {
      const batch = windows.slice(at, at + BATCH);
      const vectors = await embed(batch.map((one) => one.text));
      batch.forEach((one, index) => {
        chunks.push({
          page: page.page,
          start: one.start,
          embedding: vectorText(vectors[index] ?? []),
        });
      });
    }
  }
  await db.query(PUT, [held.id, held.extractor, JSON.stringify(chunks)]);
  return chunks.length;
};

export interface IndexRun {
  readonly indexed: number;
  readonly passages: number;
  readonly failed: readonly { readonly id: string; readonly reason: string }[];
}

// One fault of the service fails each document that follows, so a run stops after a few in a row.
const FAULTS_IN_A_ROW = 3;

/** Puts each document that is absent from the index into it. A run that stops loses only the
 * document in hand. */
export const indexPending = async (
  db: Session,
  embed: Embed = ollamaEmbed,
  options: { signal?: AbortSignal; progress?: (done: number, of: number) => void } = {},
): Promise<IndexRun> => {
  const found = await rowsOf(db, pending, PENDING, []);
  const failed: { id: string; reason: string }[] = [];
  let indexed = 0;
  let passages = 0;
  let inARow = 0;
  for (const held of found) {
    if (options.signal?.aborted === true || inARow >= FAULTS_IN_A_ROW) break;
    try {
      passages += await indexDocument(db, embed, held);
      indexed += 1;
      inARow = 0;
    } catch (cause) {
      inARow += 1;
      failed.push({ id: held.id, reason: cause instanceof Error ? cause.message : String(cause) });
    }
    options.progress?.(indexed + failed.length, found.length);
  }
  return { indexed, passages, failed };
};

/** The documents that the index cannot hold in full: with no readable text, and the large tables
 * of which it holds the head. */
export const indexGaps = async (
  db: Session,
): Promise<{ unreadable: string[]; capped: string[] }> => ({
  unreadable: (await rowsOf(db, idRow, UNREADABLE, [])).map((row) => row.id),
  capped: (await rowsOf(db, idRow, CAPPED, [TABLE_CAP])).map((row) => row.id),
});
