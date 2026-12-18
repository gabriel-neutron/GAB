// The stored NATO pair of each fact (fact_mark) must equal the pair that fact_digit and
// fact_support give now. A case that reads its database through this rollback proves it at its end.

import { expect } from 'vitest';
import { z } from 'zod';

import { rolledBack as plainRollback, type Ask } from './probe.ts';

// OFFSET 0 holds the planner from a call of fact_digit for each column that reads it.
const STALE = `
  WITH live AS (
    SELECT k.claim_key, public.fact_digit(k.claim_key)::int AS digit,
           (SELECT min(s.letter) FROM public.fact_support(k.claim_key) s
             WHERE s.author IS NOT NULL)::text AS letter
      FROM (SELECT DISTINCT p.claim_key FROM public.proposals p WHERE p.claim_key IS NOT NULL) k
    OFFSET 0
  ), want AS (
    SELECT claim_key, letter, digit FROM live WHERE digit IS NOT NULL AND letter IS NOT NULL
  ), held AS (
    SELECT m.claim_key, m.letter::text, m.digit::int FROM public.fact_mark m
  )
  (SELECT 'live' AS side, * FROM (SELECT * FROM want EXCEPT SELECT * FROM held) a)
  UNION ALL
  (SELECT 'stored' AS side, * FROM (SELECT * FROM held EXCEPT SELECT * FROM want) b)
  ORDER BY claim_key, side`;

/** Judges again each queued fact, as the worker and the release do. */
export const drainMarks = (ask: Ask): Promise<readonly unknown[]> =>
  ask('SELECT public.refresh_stale_fact_marks(1000000)');

/** Each fact whose stored pair differs from the pair of now after the queue is empty, on both
 * sides. Empty when none. */
export const staleMarks = async (ask: Ask): Promise<readonly unknown[]> => {
  await drainMarks(ask);
  return z
    .array(z.object({ side: z.string(), claim_key: z.string() }).loose())
    .parse(await ask(STALE));
};

/** A rollback that also proves, at the end of the case, that no stored pair is stale. A case that
 * ends in a failed transaction reads nothing more. */
export const rolledBack = <T>(
  identity: Parameters<typeof plainRollback>[0],
  work: (ask: Ask) => Promise<T>,
): Promise<T> =>
  plainRollback(identity, async (ask) => {
    const done = await work(ask);
    const aborted = await ask('SELECT 1').then(
      () => false,
      () => true,
    );
    if (!aborted) expect(await staleMarks(ask)).toStrictEqual([]);
    return done;
  });
