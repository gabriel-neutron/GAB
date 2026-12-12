// The index of the passages of each stored document, by their meaning. A local model gives one
// vector for each window of the text. The rows are derived: a run builds only what is absent.

import { setTimeout as sleep } from 'node:timers/promises';

import { z } from 'zod';

import { rowsOf } from './fields.ts';
import { tableFormatOf } from './table.ts';
import type { Session } from './tool.ts';

/** The vectors of some texts, one for each text and in their order. */
export type Embed = (texts: readonly string[]) => Promise<number[][]>;

/** The model reads Russian, Ukrainian and English, and its vectors have 1024 values. A change of
 * the model changes each vector: empty document_vector then and build the index again. */
export const EMBEDDING_MODEL = 'bge-m3';

// Origin of the numbers: decided, not calibrated. The known-link check (tools/passage-sample.ts)
// measures their result.
export const WINDOW = 2000;
const STEP = 1800;
// A CSV or TSV table can hold millions of rows of numbers. The index holds its head only, and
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

// A document with a readable newest text set and no vector of that set. The shortest come first,
// so a run that stops early holds as many documents as it can.
const PENDING = `SELECT d.id::text AS id, e.extractor, d.mime
    FROM public.documents d
   CROSS JOIN LATERAL (SELECT public.newest_text_extractor(d.id::text) AS extractor) e
   WHERE e.extractor IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.document_vector v
                      WHERE v.document_id = d.id AND v.extractor = e.extractor)
     AND EXISTS (SELECT 1 FROM public.document_text t
                  WHERE t.document_id = d.id AND t.extractor = e.extractor AND t.text ~ '\\S')
   ORDER BY (SELECT sum(octet_length(t.text)) FROM public.document_text t
              WHERE t.document_id = d.id AND t.extractor = e.extractor), d.id`;

const UNREADABLE = `SELECT d.id::text AS id
    FROM public.documents d
   CROSS JOIN LATERAL (SELECT public.newest_text_extractor(d.id::text) AS extractor) e
   WHERE NOT EXISTS (SELECT 1 FROM public.document_text t
                      WHERE t.document_id = d.id AND t.extractor = e.extractor AND t.text ~ '\\S')
   ORDER BY d.id`;

const LARGE = `SELECT d.id::text AS id, d.mime
    FROM public.documents d
    JOIN public.document_text t
      ON t.document_id = d.id AND t.extractor = public.newest_text_extractor(d.id::text)
   WHERE d.mime ~* 'csv|tab-separated'
   GROUP BY d.id, d.mime HAVING sum(length(t.text)) > $1::int
   ORDER BY d.id`;

// One page for each read, so the memory and the time of a statement do not grow with a file.
const PAGE = `SELECT page::int AS page, text FROM public.document_text
   WHERE document_id = $1::text AND extractor = $2::text AND page > $3::int
   ORDER BY page LIMIT 1`;

const PUT = 'SELECT public.put_document_vectors($1, $2, $3::jsonb) AS n';
const PUT_WORDS = 'SELECT public.put_document_words($1, $2, $3::int, $4::int) AS n';
// Windows for each statement, so a very large document stays under the time limit of the role.
const WORDS_CHUNK = 1000;

// A document with a vector window that has no words: new, or stopped between two chunks.
const WORDLESS = `SELECT DISTINCT v.document_id::text AS id, v.extractor
    FROM public.document_vector v
   WHERE NOT EXISTS (SELECT 1 FROM public.document_words w
                      WHERE w.document_id = v.document_id AND w.extractor = v.extractor
                        AND w.page = v.page AND w.start = v.start)
   ORDER BY id`;

const largeRow = z.object({ id: z.string(), mime: z.string().nullable() });
const pending = largeRow.extend({ extractor: z.string() });
const wordless = z.object({ id: z.string(), extractor: z.string() });
const countRow = z.object({ n: z.number().int() });

// A table of lines, as CSV or TSV. A JSON answer of an API is indexed in full.
const isTable = (mime: string | null): boolean => {
  const format = tableFormatOf(mime);
  return format === 'csv' || format === 'tsv';
};
const pageRow = z.object({ page: z.number().int(), text: z.string() });
const idRow = z.object({ id: z.string() });

// The words of a document, a chunk of windows at a time, until the door has no window left.
const giveWords = async (db: Session, id: string, extractor: string): Promise<void> => {
  for (;;) {
    const [done] = await rowsOf(db, countRow, PUT_WORDS, [id, extractor, WINDOW, WORDS_CHUNK]);
    if (done === undefined || done.n === 0) return;
  }
};

const indexDocument = async (
  db: Session,
  embed: Embed,
  held: z.output<typeof pending>,
): Promise<number> => {
  const chunks: { page: number; start: number; embedding: string }[] = [];
  const table = isTable(held.mime);
  let room = table ? TABLE_CAP : Infinity;
  for (let after = 0; room > 0;) {
    const [page] = await rowsOf(db, pageRow, PAGE, [held.id, held.extractor, after]);
    if (page === undefined) break;
    after = page.page;
    const windows = windowsOf(page.text, room);
    if (table) room -= Array.from(page.text).length;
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
  // Two doors, two transactions: a stop between them leaves a document that indexWords completes.
  await giveWords(db, held.id, held.extractor);
  return chunks.length;
};

/** Gives the words to each document that has a window with none, with a pause after each one so a
 * long run keeps the load low. It uses no model. The fault of one document does not stop the
 * others, and a run that stops loses at most one chunk. */
export const indexWords = async (
  db: Session,
  options: {
    signal?: AbortSignal;
    pauseMs?: number;
    progress?: (done: number, of: number) => void;
  } = {},
): Promise<{ done: number; failed: { id: string; reason: string }[] }> => {
  const found = await rowsOf(db, wordless, WORDLESS, []);
  const failed: { id: string; reason: string }[] = [];
  let done = 0;
  for (const held of found) {
    if (options.signal?.aborted === true) break;
    try {
      await giveWords(db, held.id, held.extractor);
      done += 1;
    } catch (cause) {
      failed.push({ id: held.id, reason: cause instanceof Error ? cause.message : String(cause) });
    }
    options.progress?.(done + failed.length, found.length);
    if (options.pauseMs !== undefined && options.pauseMs > 0) await sleep(options.pauseMs);
  }
  return { done, failed };
};

export interface IndexRun {
  readonly indexed: number;
  readonly passages: number;
  readonly failed: readonly { readonly id: string; readonly reason: string }[];
  /** The documents that the run did not try. */
  readonly left: number;
}

// After the fault of a document, a short text tells whether the service itself is down.
const answers = (embed: Embed): Promise<boolean> =>
  embed(['test']).then(
    () => true,
    () => false,
  );

/** Puts each document that is absent from the index into it. The fault of one document does not
 * stop the others, and a service that is down ends the run. A run that stops loses only the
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
  for (const held of found) {
    if (options.signal?.aborted === true) break;
    try {
      passages += await indexDocument(db, embed, held);
      indexed += 1;
    } catch (cause) {
      failed.push({ id: held.id, reason: cause instanceof Error ? cause.message : String(cause) });
      if (!(await answers(embed))) break;
    }
    options.progress?.(indexed + failed.length, found.length);
  }
  return { indexed, passages, failed, left: found.length - indexed - failed.length };
};

/** The documents that the index cannot hold in full: with no readable text, and the large tables
 * of which it holds the head. */
export const indexGaps = async (
  db: Session,
): Promise<{ unreadable: string[]; capped: string[] }> => ({
  unreadable: (await rowsOf(db, idRow, UNREADABLE, [])).map((row) => row.id),
  capped: (await rowsOf(db, largeRow, LARGE, [TABLE_CAP]))
    .filter((row) => isTable(row.mime))
    .map((row) => row.id),
});
