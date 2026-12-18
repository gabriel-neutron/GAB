// The NATO pair of a claim: the digit of its fact, and the best letter among the authors of the
// acts that the rules count as support for the fact. The pair is stored, and each case proves at its
// end that the stored pair equals the pair of now (fact-mark-probe.ts). Each case runs
// inside a transaction that rolls back.

import { expect, test } from 'vitest';
import { z } from 'zod';

import { as, cited, label, rate, reference, refusal, type Cited } from './author-fixture.ts';
import { rolledBack, staleMarks } from './fact-mark-probe.ts';
import { probe, type Ask } from './probe.ts';

const CHECK = 'SELECT public.record_research_check($1::uuid, $2, $3, $4, $5)';

const check = (ask: Ask, one: Cited, verdict: 'supported' | 'not_supported' = 'supported') =>
  as(ask, 'gabriel_checker', () =>
    ask(CHECK, [one.act, 'a-checker', 'openai', 'anthropic', verdict]),
  );

const pairShape = z.array(z.object({ act: z.uuid(), letter: z.string(), digit: z.number() }));

/** The pair of the claim of each act, as the operator role reads it, or null when there is none. */
const pairsOf = async (ask: Ask, acts: readonly string[]): Promise<(string | null)[]> => {
  const rows = pairShape.parse(
    await as(ask, 'gabriel_app', () =>
      ask('SELECT act, letter, digit::int AS digit FROM public.nato_pair($1::uuid[])', [acts]),
    ),
  );
  expect(rows.length).toBeLessThanOrEqual(acts.length);
  return acts.map((act) => {
    const row = rows.find((one) => one.act === act);
    return row === undefined ? null : `${row.letter}${String(row.digit)}`;
  });
};

const pairOf = async (ask: Ask, act: string): Promise<string | null> =>
  (await pairsOf(ask, [act]))[0] ?? null;

// Two sources that differ in every way that the proof of independence reads.
const ONE = {
  uri: 'https://one.example/a',
  text: 'The fifty seventh brigade now holds the eastern bank of the river.',
};
const TWO = {
  uri: 'https://two.example/b',
  text: 'Satellite images show the unit near the town since early spring.',
};

test('a checked fact with a rated author has a pair: the best letter of its support and its digit', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    await reference(ask, 'Author One', 'B');
    await rate(ask, 'Author Two', 'D');
    const fact = label();
    const first = await cited(ask, { author: 'Author Two', label: fact, ...ONE });
    await check(ask, first);
    const alone = await pairOf(ask, first.act);
    const second = await cited(ask, { author: 'Author One', label: fact, ...TWO });
    await check(ask, second);
    // Each act of the fact gives the pair of the fact.
    return { alone, first: await pairOf(ask, first.act), second: await pairOf(ask, second.act) };
  });
  expect(read).toStrictEqual({ alone: 'D3', first: 'B1', second: 'B1' });
});

test('a fact with no passed check has no pair', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    await rate(ask, 'Author One', 'C');
    const one = await cited(ask, { author: 'Author One', label: label(), ...ONE });
    const unchecked = await pairOf(ask, one.act);
    await check(ask, one, 'not_supported');
    return { unchecked, disputed: await pairOf(ask, one.act) };
  });
  expect(read).toStrictEqual({ unchecked: null, disputed: null });
});

test('a fact with no author letter has no pair, even with a digit', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const one = await cited(ask, { author: 'Nobody Resolved', label: label(), ...ONE });
    await check(ask, one);
    const digit = z
      .array(z.object({ digit: z.number().nullable() }))
      .parse(await ask('SELECT public.fact_digit($1)::int AS digit', [one.claimKey]))[0]?.digit;
    return { digit, pair: await pairOf(ask, one.act) };
  });
  expect(read).toStrictEqual({ digit: 6, pair: null });
});

test('the letter comes only from the acts that the rules count as support', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    await reference(ask, 'Registry', 'A');
    await reference(ask, 'Wire Agency', 'B');
    await rate(ask, 'Local Blog', 'E');
    const fact = label();
    const blog = await cited(ask, { author: 'Local Blog', label: fact, ...ONE });
    await check(ask, blog);
    // A source A that only reports what another party says, and a source B that no check passed,
    // are no support.
    const reported = await cited(ask, {
      author: 'Registry',
      label: fact,
      modality: 'attributes',
      uri: 'https://three.example/c',
      text: 'The registry quotes a local report about the brigade on the river.',
    });
    await check(ask, reported);
    await cited(ask, { author: 'Wire Agency', label: fact, ...TWO });
    return pairOf(ask, blog.act);
  });
  expect(read?.charAt(0)).toBe('E');
});

test('a party to the conflict gives C at most', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    await reference(ask, 'Defence Ministry', 'B', { party: true, controller: 'The State' });
    const one = await cited(ask, { author: 'Defence Ministry', label: label(), ...ONE });
    await check(ask, one);
    return pairOf(ask, one.act);
  });
  expect(read).toBe('C3');
});

test('an act that is not in the record gives no pair', async () => {
  const read = await rolledBack('superuser', (ask) =>
    pairOf(ask, '00000000-0000-4000-8000-000000000000'),
  );
  expect(read).toBeNull();
});

test('two claims of one fact get one pair, also when one source gave only one of the values', async () => {
  // Known cost: the fact of a new entity is the entity, and not each of its values. So a value
  // that a weak author gave takes the letter of a strong author that gave another value.
  const read = await rolledBack('superuser', async (ask) => {
    await reference(ask, 'Registry', 'A');
    await rate(ask, 'Local Blog', 'E');
    const fact = label();
    const registry = await cited(ask, { author: 'Registry', label: fact, ...ONE });
    await check(ask, registry);
    const blog = await cited(ask, { author: 'Local Blog', label: fact, value: '100', ...TWO });
    await check(ask, blog);
    return pairsOf(ask, [registry.act, blog.act]);
  });
  expect(read).toStrictEqual(['A1', 'A1']);
});

test('only the operator role can read a pair: the AI roles and the public read role cannot', async () => {
  const said = await rolledBack('superuser', async (ask) => {
    await rate(ask, 'Author One', 'C');
    const one = await cited(ask, { author: 'Author One', label: label(), ...ONE });
    await check(ask, one);
    const app = await pairOf(ask, one.act);
    const refused: (string | null)[] = [];
    for (const role of ['gabriel_agent', 'gabriel_research', 'gabriel_checker', 'gabriel_read'])
      refused.push(
        await refusal(ask, () =>
          as(ask, role, () => ask('SELECT * FROM public.nato_pair($1::uuid[])', [[one.act]])),
        ),
      );
    return { app, refused };
  });
  expect(said.app).toBe('C3');
  for (const one of said.refused) expect(one).toMatch(/permission denied/u);
});

test('the stored pair of each fact of the record equals the pair of now', async () => {
  const stale = await rolledBack('superuser', staleMarks);
  expect(stale).toStrictEqual([]);
});

test('the write of migration 0113 gives each fact its pair again from an empty table', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    await reference(ask, 'Author One', 'B');
    await rate(ask, 'Author Two', 'D');
    const fact = label();
    const first = await cited(ask, { author: 'Author Two', label: fact, ...ONE });
    await check(ask, first);
    const second = await cited(ask, { author: 'Author One', label: fact, ...TWO });
    await check(ask, second);
    await ask('DELETE FROM public.fact_mark');
    const empty = await pairOf(ask, first.act);
    await ask(`SELECT public.refresh_fact_mark(ARRAY(
                 SELECT DISTINCT p.claim_key FROM public.proposals p
                  WHERE p.claim_key IS NOT NULL AND p.originator IS NOT NULL
                    AND p.status <> 'rejected'))`);
    return { empty, filled: await pairOf(ask, first.act) };
  });
  expect(read).toStrictEqual({ empty: null, filled: 'B1' });
});

test('a second writer of one fact waits until the first transaction ends, and then sees its act', async () => {
  const fact = label();
  const waited = await probe('superuser', (first) =>
    probe('superuser', async (second) => {
      await first('BEGIN');
      await second('BEGIN');
      // A wait on a lock that the case does not expect ends the case, and does not hang it.
      await second(`SET LOCAL lock_timeout = '10s'`);
      try {
        // Each writer has its own reference author, so the second writer waits on no row of the first.
        await rate(first, 'Writer One', 'C', { references: ['Reference Of Writer One'] });
        await rate(second, 'Writer Two', 'D', { references: ['Reference Of Writer Two'] });
        await check(first, await cited(first, { author: 'Writer One', label: fact, ...ONE }));
        const [pid] = z
          .array(z.object({ pid: z.number() }))
          .parse(await second('SELECT pg_backend_pid() AS pid'));
        const late = cited(second, { author: 'Writer Two', label: fact, ...TWO }).then((one) =>
          check(second, one),
        );
        // The second writer stops on the lock of the fact, and not on another lock.
        let blocked = false;
        for (let tries = 0; tries < 50 && !blocked; tries += 1) {
          await new Promise((done) => setTimeout(done, 100));
          blocked =
            (
              await first(
                `SELECT 1 FROM pg_locks WHERE pid = $1 AND locktype = 'advisory' AND NOT granted`,
                [pid?.pid],
              )
            ).length > 0;
        }
        await first('ROLLBACK');
        await late;
        expect(await staleMarks(second)).toStrictEqual([]);
        return blocked;
      } finally {
        await first('ROLLBACK');
        await second('ROLLBACK');
      }
    }),
  );
  expect(waited).toBe(true);
});
