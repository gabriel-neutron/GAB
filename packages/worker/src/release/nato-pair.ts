import { z } from 'zod';

import type { Queryable } from '../queryable.ts';
import { inOneSnapshot } from './snapshot.ts';

/** The text that a claim with no full pair shows in each file of a release, never an empty value. */
export const NOT_RATED = 'not rated';

const pairRow = z.object({
  act: z.uuid(),
  letter: z.enum(['A', 'B', 'C', 'D', 'E', 'F']),
  digit: z.number().int().min(1).max(6),
});

/** The NATO pair of a claim: the letter of the best author that supports its fact, and the digit
 * of the fact. The database judges each one apart. */
export type NatoPair = Omit<z.output<typeof pairRow>, 'act'>;

/** The pair of each claim that has one, by the identifier of the claim. A claim with no digit, or
 * with no author letter, is not in the map. The database computes each pair from the act that the
 * claim names. */
export const readNatoPairs = async (
  db: Queryable,
  claims: readonly { readonly claim_id: string; readonly act_id: string }[],
): Promise<ReadonlyMap<string, NatoPair>> => {
  const acts = [...new Set(claims.map((one) => one.act_id))];
  const { rows } = await db.query(
    'SELECT act, letter, digit::int AS digit FROM public.nato_pair($1::uuid[])',
    [acts],
  );
  const byAct = new Map(
    z
      .array(pairRow)
      .parse(rows)
      .map(({ act, ...pair }) => [act, pair] as const),
  );
  return new Map(
    claims.flatMap((one) => {
      const pair = byAct.get(one.act_id);
      return pair === undefined ? [] : [[one.claim_id, pair] as const];
    }),
  );
};

/** Empties the queue of facts whose stored pair must be judged again, and gives the number of
 * queue rows that it took. Each call of the database function is its own statement, so call this
 * outside a transaction: each turn then sees each act that a writer committed. */
export const drainFactMarks = async (db: Queryable): Promise<number> => {
  let taken = 0;
  for (;;) {
    const { rows } = await db.query('SELECT public.refresh_stale_fact_marks() AS taken');
    const turn = z.array(z.object({ taken: z.number() })).parse(rows)[0]?.taken ?? 0;
    if (turn === 0) return taken;
    taken += turn;
  }
};

// Origin of the number: decided, not calibrated. A write must land in the short gap between the
// drain and the snapshot to cost one more turn.
const SNAPSHOT_TRIES = 3;

/** Runs the work in one read-only snapshot with current NATO pairs: it empties the queue first,
 * and when a write changes a pair before the snapshot opens, `nato_pair` refuses the read, and
 * the work runs again after a new drain. */
export const inCurrentSnapshot = async <T>(db: Queryable, work: () => Promise<T>): Promise<T> => {
  for (let tries = 1; ; tries += 1) {
    await drainFactMarks(db);
    try {
      return await inOneSnapshot(db, work);
    } catch (fault) {
      const late = fault instanceof Error && 'code' in fault && fault.code === '40001';
      if (!late || tries >= SNAPSHOT_TRIES) throw fault;
    }
  }
};
