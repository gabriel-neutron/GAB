// The vectors of the passages: one door replaces the rows of one document, the index finds each
// pending document, and the search reads the newest text set only. Each test rolls back.

import { indexGaps, indexPending, indexWords } from '@gab/tools/passage-index';
import { searchPassages } from '@gab/tools/search-passages';
import { expect, test } from 'vitest';
import { z } from 'zod';

import { probe, type Ask } from './probe.ts';

const rolledBack = <T>(work: (ask: Ask) => Promise<T>): Promise<T> =>
  probe('superuser', async (ask) => {
    await ask('BEGIN');
    try {
      return await work(ask);
    } finally {
      await ask('ROLLBACK');
    }
  });

const READABLE = 'doc_7ec701';
const BLANK = 'doc_7ec702';

const stored = async (ask: Ask): Promise<void> => {
  for (const [id, hash, text] of [
    [READABLE, 'c', 'the tanker loads oil'],
    [BLANK, 'd', '  '],
  ] as const) {
    await ask(
      `INSERT INTO public.documents (id, kind, title, s3_key, sha256, mime, retrieved_at)
       VALUES ($1, 'file', 'a report', $2, $3, 'text/plain', current_date)`,
      [id, `raw/${id}`, hash.repeat(64)],
    );
    await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
      id,
      JSON.stringify([text]),
      'text-1',
    ]);
  }
};

const vector = Array.from({ length: 1024 }, (_, at) => (at === 0 ? 1 : 0));
const embed = (texts: readonly string[]) => Promise.resolve(texts.map(() => vector));

const sessionOf = (ask: Ask) => ({
  query: async (text: string, values: unknown[]) => ({ rows: await ask(text, values) }),
});

test('the index takes a new text and the research role finds it', () =>
  rolledBack(async (ask) => {
    await stored(ask);
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_agent');
    const first = await indexPending(sessionOf(ask), embed);
    expect(first.failed).toStrictEqual([]);
    expect((await indexPending(sessionOf(ask), embed)).indexed).toBe(0);
    const gaps = await indexGaps(sessionOf(ask));
    expect(gaps.unreadable).toContain(BLANK);
    expect(gaps.unreadable).not.toContain(READABLE);

    await ask('RESET SESSION AUTHORIZATION');
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_research');
    const answer = await searchPassages.run(
      sessionOf(ask),
      { query: 'oil tanker', uncitedOnly: false, limit: 30 },
      { embed, now: () => new Date() },
    );
    expect(answer.passages.find((one) => one.document === READABLE)).toMatchObject({
      page: 1,
      fromCharacter: 0,
      text: 'the tanker loads oil',
      similarity: 1,
    });
  }));

test('a newer text set leaves no passage of the older one', () =>
  rolledBack(async (ask) => {
    await stored(ask);
    await indexPending(sessionOf(ask), embed);
    await ask(
      `INSERT INTO public.document_text (document_id, extractor, page, text, created_at)
       VALUES ($1, 'text-2', 1, 'a newer reading', now() + interval '1 hour')`,
      [READABLE],
    );
    await indexPending(sessionOf(ask), embed);
    expect(
      await ask('SELECT DISTINCT extractor FROM public.document_vector WHERE document_id = $1', [
        READABLE,
      ]),
    ).toStrictEqual([{ extractor: 'text-2' }]);
  }));

test('an entity gives the question, and its cited documents can be left out', () =>
  rolledBack(async (ask) => {
    await stored(ask);
    await indexPending(sessionOf(ask), embed);
    const [held] = z.array(z.object({ id: z.string(), document: z.string() })).parse(
      await ask(
        `SELECT e.id::text AS id, v.document_id::text AS document
           FROM public.entities e
           JOIN public.document_vector v ON v.document_id::text = ANY(e.sources::text[])
          ORDER BY 1, 2 LIMIT 1`,
      ),
    );
    if (held === undefined) throw new Error('the fixture holds no entity with an indexed source');
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_research');
    const found = async (uncitedOnly: boolean): Promise<string[]> =>
      (
        await searchPassages.run(
          sessionOf(ask),
          { entity: held.id, uncitedOnly, limit: 30 },
          { embed, now: () => new Date() },
        )
      ).passages.map((one) => one.document);
    expect(await found(false)).toContain(held.document);
    const uncited = await found(true);
    expect(uncited).toContain(READABLE);
    expect(uncited).not.toContain(held.document);
  }));

test('the research role holds no door to the vectors', () =>
  rolledBack(async (ask) => {
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_research');
    await expect(
      ask("SELECT public.put_document_vectors('doc_7ec701', 'x', '[]')"),
    ).rejects.toThrow(/permission denied/u);
  }));

// A vector that points elsewhere, so only the words can bring a passage up.
const elsewhere = Array.from({ length: 1024 }, (_, at) => (at === 1 ? 1 : 0));
const embedElsewhere = (texts: readonly string[]) => Promise.resolve(texts.map(() => elsewhere));

test('the words bring a passage that the meaning ranks last, and the research role reads it', () =>
  rolledBack(async (ask) => {
    await stored(ask);
    await indexPending(sessionOf(ask), embed);
    expect(
      await ask('SELECT count(*)::int AS n FROM public.document_words WHERE document_id = $1', [
        READABLE,
      ]),
    ).toStrictEqual([{ n: 1 }]);
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_research');
    const found = async (query: string): Promise<string[]> =>
      (
        await searchPassages.run(
          sessionOf(ask),
          { query, uncitedOnly: false, limit: 30 },
          { embed: embedElsewhere, now: () => new Date() },
        )
      ).passages.map((one) => one.document);
    expect(await found('tanker loads')).toContain(READABLE);
    // Words that no passage holds leave only the list by meaning, which holds the passage too.
    expect(await found('zzqx')).toContain(READABLE);
  }));

test('a document with vectors and no words gets them, and a second run does nothing', () =>
  rolledBack(async (ask) => {
    await stored(ask);
    await indexPending(sessionOf(ask), embed);
    await ask('DELETE FROM public.document_words');
    expect(await indexWords(sessionOf(ask))).toBeGreaterThanOrEqual(1);
    expect(await indexWords(sessionOf(ask))).toBe(0);
    expect(
      await ask(
        `SELECT count(*)::int AS n FROM public.document_words
          WHERE document_id = $1 AND words @@ phraseto_tsquery('russian', 'tanker loads')`,
        [READABLE],
      ),
    ).toStrictEqual([{ n: 1 }]);
  }));

test('the research role holds no door to the words', () =>
  rolledBack(async (ask) => {
    await ask('SET LOCAL SESSION AUTHORIZATION gabriel_research');
    await expect(ask("SELECT public.put_document_words('doc_7ec701', 'x', 2000)")).rejects.toThrow(
      /permission denied/u,
    );
  }));
