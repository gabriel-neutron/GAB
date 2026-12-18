// The named rules decide each unit in the database. Each case runs inside a transaction that rolls
// back, so the census tests count the same rows before and after. The test database is shared, so
// every case reads only the rows that it wrote.

import { randomUUID } from 'node:crypto';

import { expect, test } from 'vitest';
import { z } from 'zod';

import {
  as,
  cited,
  join,
  label,
  OWN_RECORD,
  OWN_SITE,
  rate as worker,
  reference,
  refusal,
  type Cited,
  type Source,
} from './author-fixture.ts';
import { rolledBack, type Ask } from './probe.ts';

const EXTRACTOR = 'decide-by-rules-test@1';
const PAGE = 'The 57th Brigade is part of the 5th Army.';
const MANUAL = 'validated manually by the operator';

const id = z.array(z.object({ id: z.uuid() }));

const first = async (ask: Ask, text: string, values: readonly unknown[] = []): Promise<string> => {
  const [row] = id.parse(await ask(text, values));
  if (row === undefined) throw new Error('the statement returned no row');
  return row.id;
};

// An act of the extractor names the call of the model that made it.
const call = async (ask: Ask): Promise<string> =>
  as(ask, 'gabriel_agent', () =>
    first(
      ask,
      `SELECT public.record_model_call('extractor', 'v2', 'openrouter', 'a-model', $1, 120,
         'ok', NULL, 'a-model', 10, 5) AS id`,
      ['e'.repeat(64)],
    ),
  );

const document = async (ask: Ask, uri: string | null = null): Promise<string> => {
  const doc = `doc_${randomUUID().slice(0, 8)}`;
  await ask(
    `SELECT public.put_document($1, 'file', $2, $3, $4, NULL, NULL, 'text/plain',
       '2026-10-07'::date)`,
    [doc, `Source ${doc}`, `raw/${doc}.txt`, uri],
  );
  await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    doc,
    JSON.stringify([PAGE]),
    EXTRACTOR,
  ]);
  return doc;
};

// An entity that the record holds, so that a relation between two of them is a unit of one act.
const held = async (ask: Ask, label: string): Promise<string> => {
  const act = await as(ask, 'gabriel_app', () =>
    first(
      ask,
      `SELECT public.propose_change('create_entity', $1::jsonb, ARRAY['manual']::text[]) AS id`,
      [JSON.stringify({ type: 'military_unit', label })],
    ),
  );
  return first(
    ask,
    `INSERT INTO public.entities (type, label, sources, promoted_from)
     VALUES ('military_unit', $1, ARRAY['manual']::doc_id[], $2) RETURNING id`,
    [label, act],
  );
};

interface Act {
  readonly role?: string;
  readonly author: string;
  readonly src: string;
  readonly dst: string;
  readonly dissent?: boolean;
}

// One act of a machine that links two elements, and the identifier it got.
const link = async (ask: Ask, act: Act): Promise<string> => {
  const doc = await document(ask);
  const item = randomUUID();
  const made = (act.role ?? 'gabriel_agent') === 'gabriel_agent' ? await call(ask) : null;
  await as(ask, act.role ?? 'gabriel_agent', () =>
    ask('SELECT item FROM public.propose_batch($1::jsonb)', [
      JSON.stringify([
        {
          id: item,
          op: 'create_relation',
          payload: { type: 'subordinate_to', src_id: act.src, dst_id: act.dst, sources: [doc] },
          src: [doc],
          names: [act.src, act.dst],
          model_call_id: made,
          originator: act.author,
          modality: 'asserts',
          ...(act.dissent === true ? { dissent: true, dissent_reason: 'two readings differ' } : {}),
          citations: [
            { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: PAGE.length },
          ],
        },
      ]),
    ]),
  );
  return item;
};

const decision = z.object({
  status: z.string(),
  decided_by: z.string().nullable(),
  decided_as: z.string().nullable(),
  decision_origin: z.string().nullable(),
  reject_reason: z.string().nullable(),
});

const stateOf = async (ask: Ask, act: string) => {
  const [row] = z.array(decision).parse(
    await ask(
      `SELECT status, decided_by, decided_as, decision_origin, reject_reason
         FROM public.proposals WHERE id = $1`,
      [act],
    ),
  );
  if (row === undefined) throw new Error('the record holds no such act');
  return row;
};

const ruleOf = async (ask: Ask, act: string): Promise<string | null> => {
  const [row] = z
    .array(z.object({ rule: z.string().nullable() }))
    .parse(
      await ask('SELECT public.unit_rule(unit_id) AS rule FROM public.proposals WHERE id = $1', [
        act,
      ]),
    );
  return row?.rule ?? null;
};

const ends = async (ask: Ask) => ({
  child: await held(ask, `Child ${randomUUID()}`),
  parent: await held(ask, `Parent ${randomUUID()}`),
});

const name = () => `Author ${randomUUID()}`;

// The operator puts A and B into the reference set, each with its site. The worker rates every
// other letter.
const rate = (ask: Ask, author: string, letter: string): Promise<unknown> =>
  letter === 'A' || letter === 'B'
    ? reference(ask, author, letter, OWN_SITE)
    : worker(ask, author, letter);

const check = (ask: Ask, one: Cited, verdict = 'supported'): Promise<unknown> =>
  as(ask, 'gabriel_checker', () =>
    ask('SELECT public.record_research_check($1::uuid, $2, $3, $4, $5)', [
      one.act,
      'a-checker',
      'openai',
      'anthropic',
      verdict,
    ]),
  );

// Two sources that differ in every way that the proof of independence reads.
const ONE: Partial<Source> = {
  uri: 'https://one.example/a',
  text: 'The fifty seventh brigade now holds the eastern bank of the river.',
};
const TWO: Partial<Source> = {
  uri: 'https://two.example/b',
  text: 'Satellite images show the unit near the town since early spring.',
};
// A record on a site of its author.
const OWN: Partial<Source> = { ...ONE, uri: OWN_RECORD };

// One act of the research AI that links two elements, with one citation of a document of its own.
// Acts with the same ends make one claim, and they are no twins, so each one is a unit.
const linked = async (
  ask: Ask,
  end: { readonly child: string; readonly parent: string },
  source: Partial<Source> & { readonly author: string },
): Promise<Cited> => {
  const doc = `doc_${randomUUID().slice(0, 8)}`;
  const text = source.text ?? PAGE;
  await ask(
    `SELECT public.put_document($1, 'file', $2, $3, $4, NULL, NULL, 'text/plain',
       '2026-10-07'::date)`,
    [doc, `Source ${doc}`, `raw/${doc}.txt`, source.uri ?? null],
  );
  await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    doc,
    JSON.stringify([text]),
    EXTRACTOR,
  ]);
  const item = {
    id: randomUUID(),
    op: 'create_relation',
    payload: { type: 'subordinate_to', src_id: end.child, dst_id: end.parent, sources: [doc] },
    src: [doc],
    names: [end.child, end.parent],
    model_call_id: null,
    originator: source.author,
    modality: source.modality ?? 'asserts',
    citations: [
      { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: Array.from(text).length },
    ],
  };
  const act = await as(ask, 'gabriel_research', () =>
    first(ask, 'SELECT proposal_id AS id FROM public.propose_batch($1::jsonb)', [
      JSON.stringify([item]),
    ]),
  );
  return { act, citation: '', claimKey: '' };
};

// One act of the research AI, with its own citation of one document. The caller sets the rest.
const acted = (doc: string, author: string, extra: Record<string, unknown>) => ({
  id: randomUUID(),
  src: [doc],
  names: [],
  model_call_id: null,
  originator: author,
  modality: 'asserts',
  citations: [{ document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: PAGE.length }],
  ...extra,
});

const researched = (ask: Ask, items: readonly unknown[]): Promise<readonly unknown[]> =>
  as(ask, 'gabriel_research', () =>
    ask('SELECT proposal_id FROM public.propose_batch($1::jsonb)', [JSON.stringify(items)]),
  );

// One new entity under a parent of the record, with two relations that set its role differently.
// The entity and the first relation come from the first author, the second relation from the
// second. The identifier of the entity is the identifier of its unit.
const contested = async (ask: Ask, authors: readonly [string, string]): Promise<string> => {
  const { parent } = await ends(ask);
  const doc = await document(ask);
  const child = randomUUID();
  const role = (author: string, value: string) =>
    acted(doc, author, {
      op: 'create_relation',
      payload: {
        type: 'subordinate_to',
        src_id: child,
        dst_id: parent,
        sources: [doc],
        attrs: { role: { v: value, src: [doc] } },
      },
      names: [child, parent],
    });
  await researched(ask, [
    acted(doc, authors[0], {
      id: child,
      op: 'create_entity',
      payload: { type: 'military_unit', label: `Child ${child}`, sources: [doc] },
    }),
    role(authors[0], 'reserve'),
    role(authors[1], 'line'),
  ]);
  return child;
};

const unitRule = async (ask: Ask, unit: string): Promise<string | null> => {
  const [row] = z
    .array(z.object({ rule: z.string().nullable() }))
    .parse(await ask('SELECT public.unit_rule($1::uuid) AS rule', [unit]));
  return row?.rule ?? null;
};

const STRONG = /^rule strong_sources v\d+ \(fact digits: [0-9, ]+\)$/u;

test('a fact with one source A is accepted when the check passes, with its origin and inputs', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...OWN });
    const before = (await stateOf(ask, one.act)).status;
    await check(ask, one);
    return {
      before,
      state: await stateOf(ask, one.act),
      written: await ask('SELECT 1 FROM public.entities WHERE promoted_from = $1', [one.act]),
    };
  });
  expect(read.before).toBe('pending');
  expect(read.state).toMatchObject({
    status: 'accepted',
    decided_by: 'rule strong_sources v1',
    decided_as: 'rule',
  });
  expect(read.state.decision_origin).toBe('rule strong_sources v1 (fact digits: 3)');
  expect(read.written).toHaveLength(1);
});

// A source A counts alone only on a site of its author. A copy on any other site needs a second
// independent source.
test.each([
  ['on the site of its author', 'https://register.example/entry/1', 'accepted'],
  ['on a host below that site', 'https://records.register.example/entry/1', 'accepted'],
  ['on that site with www and capitals', 'https://WWW.Register.Example/entry/1', 'accepted'],
  ['on a news site', 'https://news.example/ofac-lists-a-tanker', 'pending'],
  ['on a host that ends with the same letters', 'https://notregister.example/entry/1', 'pending'],
  ['on a host that holds the site', 'https://register.example.attacker.example/entry', 'pending'],
  ['with no address', null, 'pending'],
  ['with a user part that names the site', 'https://register.example@evil.example/x', 'pending'],
  ['with a backslash before the site', 'https://evil.example\\@register.example/x', 'pending'],
  ['with a space in the address', 'https://register.example/a b', 'pending'],
])('a lone source A %s gives the status %s', async (_case, uri, status) => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...ONE, uri });
    await check(ask, one);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe(status);
  if (status === 'pending') expect(read.rule).toBe('weak_sources');
});

test('a source A that also cites a copy on another site does not count alone', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const own = await document(ask, OWN_RECORD);
    const copy = await document(ask, 'https://news.example/a-copy');
    const fact = {
      ...acted(own, author, {
        op: 'create_entity',
        payload: { type: 'military_unit', label: label(), sources: [own, copy] },
      }),
      src: [own, copy],
      citations: [own, copy].map((doc) => ({
        document: doc,
        text_extractor: EXTRACTOR,
        page: 1,
        start: 0,
        end: PAGE.length,
      })),
    };
    await researched(ask, [fact]);
    await check(ask, { act: fact.id, citation: '', claimKey: '' });
    return { state: await stateOf(ask, fact.id), rule: await ruleOf(ask, fact.id) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('an upload that held its address before the address rule is on no site', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...OWN });
    await ask(
      `UPDATE public.documents SET uri_before_pu1 = true
        WHERE id = (SELECT doc_id FROM public.citation WHERE id = $1)`,
      [one.citation],
    );
    await check(ask, one);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('a party to the conflict rated A does not count alone, even on its own site', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await reference(ask, author, 'A', { ...OWN_SITE, party: true, controller: 'A State' });
    const one = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, one);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('a source A with no site never counts alone, even on the site of the record', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await reference(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, one);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('a copy of a record A on a news site counts with a second independent source', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [issuer, other] = [name(), name()];
    await rate(ask, issuer, 'A');
    await rate(ask, other, 'C');
    const end = await ends(ask);
    const copy = await linked(ask, end, { author: issuer, ...ONE });
    const second = await linked(ask, end, { author: other, ...TWO });
    await check(ask, copy);
    const alone = (await stateOf(ask, copy.act)).status;
    await check(ask, second);
    return { alone, after: await stateOf(ask, copy.act) };
  });
  expect(read.alone).toBe('pending');
  expect(read.after.status).toBe('accepted');
});

test('the sites that the operator gives later to an author A free the units that waited', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await reference(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, one);
    const before = (await stateOf(ask, one.act)).status;
    const give = (sites: readonly string[]) =>
      as(ask, 'gabriel_app', () =>
        ask('SELECT public.store_reference_sites($1, $2::text[]) AS said', [author, sites]),
      );
    const filled = await give(OWN_SITE.sites);
    const after = await stateOf(ask, one.act);
    return {
      before,
      after,
      filled,
      same: await give([...OWN_SITE.sites].reverse()),
      other: await give(['other.example']),
      stranger: await as(ask, 'gabriel_app', () =>
        ask('SELECT public.store_reference_sites($1, $2::text[]) AS said', [
          name(),
          OWN_SITE.sites,
        ]),
      ),
    };
  });
  expect(read.before).toBe('pending');
  expect(read.after.status).toBe('accepted');
  expect(read.filled).toStrictEqual([{ said: 'filled' }]);
  expect(read.same).toStrictEqual([{ said: 'same' }]);
  expect(read.other).toStrictEqual([{ said: 'other' }]);
  expect(read.stranger).toStrictEqual([{ said: 'not_in_set' }]);
});

test.each([
  ['a source A with no check', 'A', 'none'],
  ['a source A with a check of the same family', 'A', 'same'],
  ['a source A with an unclear check', 'A', 'unclear'],
  ['a source B with a passed check', 'B', 'supported'],
])('%s waits', async (_case, letter, verdict) => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, letter);
    const one = await cited(ask, { author, label: label(), ...ONE });
    if (verdict === 'same') {
      await as(ask, 'gabriel_checker', () =>
        ask(
          "SELECT public.record_research_check($1::uuid, 'm', 'anthropic', 'Anthropic', 'supported')",
          [one.act],
        ),
      );
    } else if (verdict !== 'none') {
      await check(ask, one, verdict);
    }
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('two independent citations, one B and one C, pass when the last check ends', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [one, two] = [name(), name()];
    await rate(ask, one, 'B');
    await rate(ask, two, 'C');
    const end = await ends(ask);
    const early = await linked(ask, end, { author: one, ...ONE });
    const late = await linked(ask, end, { author: two, ...TWO });
    const before = (await stateOf(ask, early.act)).status;
    await check(ask, early);
    const half = (await stateOf(ask, early.act)).status;
    await check(ask, late);
    const after = await stateOf(ask, early.act);
    return { before, half, after };
  });
  expect(read.before).toBe('pending');
  expect(read.half).toBe('pending');
  expect(read.after.status).toBe('accepted');
  expect(read.after.decision_origin).toMatch(STRONG);
});

test.each([
  ['two citations with no proof of independence', 'B', 'B', 'https://one.example/other', false],
  ['two citations of two C authors', 'C', 'C', 'https://two.example/b', false],
  ['a citation B and a citation D', 'B', 'D', 'https://two.example/b', false],
  ['two citations of one author', 'B', 'B', 'https://two.example/b', true],
])('%s do not pass', async (_case, first_letter, second_letter, uri, same) => {
  const read = await rolledBack('superuser', async (ask) => {
    const [one, other] = [name(), name()];
    await rate(ask, one, first_letter);
    await rate(ask, other, second_letter);
    const end = await ends(ask);
    const early = await linked(ask, end, { author: one, ...ONE });
    const late = await linked(ask, end, { author: same ? one : other, ...TWO, uri });
    await check(ask, early);
    await check(ask, late);
    return stateOf(ask, early.act);
  });
  expect(read.status).toBe('pending');
});

test('a new letter makes a unit that waits go through the rules again', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    const one = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, one);
    const before = (await stateOf(ask, one.act)).status;
    await rate(ask, author, 'A');
    return { before, after: await stateOf(ask, one.act) };
  });
  expect(read.before).toBe('pending');
  expect(read.after.decision_origin).toMatch(STRONG);
});

test('a name that joins a known author makes a unit that waits go through the rules again', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [known, other, alias] = [name(), name(), name()];
    await rate(ask, known, 'B');
    await rate(ask, other, 'C');
    const end = await ends(ask);
    const early = await linked(ask, end, { author: known, ...ONE });
    const late = await linked(ask, end, { author: alias, ...TWO });
    await check(ask, early);
    await check(ask, late);
    const before = (await stateOf(ask, early.act)).status;
    await join(ask, alias, other);
    return { before, after: await stateOf(ask, early.act) };
  });
  expect(read.before).toBe('pending');
  expect(read.after.status).toBe('accepted');
});

test('a join into an author A or B goes to the operator', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [known, alias] = [name(), name()];
    await rate(ask, known, 'A');
    const one = await cited(ask, { author: alias, label: label(), ...ONE });
    await check(ask, one);
    await join(ask, alias, known);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a unit with only sources D or E waits, and no rule rejects it', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [weak, worse] = [name(), name()];
    await rate(ask, weak, 'D');
    await rate(ask, worse, 'E');
    const end = await ends(ask);
    const one = await linked(ask, end, { author: weak, ...ONE });
    const two = await linked(ask, end, { author: worse, ...TWO });
    await check(ask, one);
    await check(ask, two);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('a check that disputes the fact goes to the operator even with a source A', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...ONE });
    await check(ask, one, 'not_supported');
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a denial by a party to the conflict goes to the operator, and one by an author F does not', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [source, party] = [name(), name()];
    await worker(ask, source, 'C');
    await worker(ask, party, 'C', { controller: 'A State', party: true });
    const end = await ends(ask);
    const one = await linked(ask, end, { author: source, ...ONE });
    await linked(ask, end, { author: name(), modality: 'denies', ...TWO });
    const free = await ruleOf(ask, one.act);
    await linked(ask, end, {
      author: party,
      modality: 'denies',
      uri: 'https://three.example/c',
      text: 'The ministry says that this unit is not on that bank.',
    });
    return { free, party: await ruleOf(ask, one.act) };
  });
  expect(read.free).toBe('weak_sources');
  expect(read.party).toBe('doubt');
});

test('a link from an element to itself is rejected by the impossible rule, with its origin', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const { child } = await ends(ask);
    const act = await link(ask, { author: name(), src: child, dst: child });
    return stateOf(ask, act);
  });
  expect(read).toMatchObject({
    status: 'rejected',
    decided_by: 'rule impossible v1',
    decided_as: 'rule',
  });
  expect(read.decision_origin).toMatch(/^rule impossible v1 \(fact digits: [0-9a-z, ]+\)$/u);
});

test('a link to an element that was rejected is rejected by the impossible rule', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const { parent } = await ends(ask);
    const doc = await document(ask);
    const gone = randomUUID();
    const made = await call(ask);
    await as(ask, 'gabriel_agent', () =>
      ask('SELECT item FROM public.propose_batch($1::jsonb)', [
        JSON.stringify([
          {
            id: gone,
            op: 'create_entity',
            payload: { type: 'military_unit', label: `Gone ${gone}`, sources: [doc] },
            src: [doc],
            names: [],
            model_call_id: made,
            originator: name(),
            modality: 'asserts',
            citations: [
              { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: PAGE.length },
            ],
          },
        ]),
      ]),
    );
    await ask(
      `UPDATE public.proposals SET status = 'rejected', decided_at = now(), decided_by = 'a test',
         reject_reason = 'duplicate' WHERE id = $1`,
      [gone],
    );
    const act = await link(ask, { author: name(), src: gone, dst: parent });
    return stateOf(ask, act);
  });
  expect(read).toMatchObject({ status: 'rejected', reject_reason: 'end_rejected' });
  expect(read.decision_origin).toMatch(/^rule impossible v1/u);
});

test('the rule reads the fault of a pending unit that links an element to itself', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const { child } = await ends(ask);
    const act = await as(ask, 'gabriel_app', () =>
      first(
        ask,
        `SELECT public.propose_change('create_relation', $1::jsonb, ARRAY['manual']::text[], NULL,
           NULL, $2::uuid[]) AS id`,
        [JSON.stringify({ type: 'subordinate_to', src_id: child, dst_id: child }), [child]],
      ),
    );
    return { state: await stateOf(ask, act), rule: await ruleOf(ask, act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('impossible');
});

test('a dispute goes to the operator even with a source A', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), dissentReason: 'two readings', ...ONE });
    await check(ask, one);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a claim that the operator rejected before goes to the operator even with a source A', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const { child, parent } = await ends(ask);
    const old = await link(ask, { author: name(), src: child, dst: parent });
    await ask(
      `UPDATE public.proposals SET status = 'rejected', decided_at = now(), decided_by = 'a test',
         reject_reason = 'wrong_value' WHERE id = $1`,
      [old],
    );
    const act = await link(ask, { author, src: child, dst: parent });
    return { state: await stateOf(ask, act), rule: await ruleOf(ask, act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a claim that a rule rejected is not rejected before, so a new source A decides it again', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const { child, parent } = await ends(ask);
    const old = await link(ask, { author: name(), src: child, dst: parent });
    await ask(
      `UPDATE public.proposals SET status = 'rejected', decided_at = now(), decided_by = 'a test',
         decided_as = 'rule', decision_origin = 'rule weak_sources v1',
         reject_reason = 'wrong_value' WHERE id = $1`,
      [old],
    );
    const act = await link(ask, { author, src: child, dst: parent });
    return { state: await stateOf(ask, act), rule: await ruleOf(ask, act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).not.toBe('doubt');
});

test('the impossible rule comes before the doubt rule', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const { child } = await ends(ask);
    const act = await link(ask, { author: name(), src: child, dst: child, dissent: true });
    return stateOf(ask, act);
  });
  expect(read.decision_origin).toMatch(/^rule impossible v1/u);
});

test('the threshold is a row of configuration, and the origin names the new version', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [row] = z
      .array(z.object({ version: z.number(), settings: z.record(z.string(), z.string()) }))
      .parse(
        await ask(`SELECT version, settings FROM public.rule_config WHERE rule = 'strong_sources'`),
      );
    await ask(
      `UPDATE public.rule_config SET version = 2, settings = '{"single":"B","pair":"C","other":"D"}'
        WHERE rule = 'strong_sources'`,
    );
    const author = name();
    await rate(ask, author, 'B');
    const one = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, one);
    return { start: row, state: await stateOf(ask, one.act) };
  });
  expect(read.start).toStrictEqual({
    version: 1,
    settings: { single: 'A', pair: 'B', other: 'C' },
  });
  expect(read.state.decided_by).toBe('rule strong_sources v2');
  expect(read.state.decision_origin).toMatch(/^rule strong_sources v2 /u);
});

test('a decision of the operator records that it was validated manually', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const { child, parent } = await ends(ask);
    const accepted = await as(ask, 'gabriel_app', () =>
      first(
        ask,
        `SELECT proposal_id AS id FROM public.sign_change('the writer door', 'create_relation',
           $1::jsonb, ARRAY['manual']::text[], NULL, NULL, $2::uuid[])`,
        [
          JSON.stringify({ type: 'subordinate_to', src_id: child, dst_id: parent }),
          [child, parent],
        ],
      ),
    );
    const act = await link(ask, { author: name(), src: parent, dst: child });
    await ask(
      `UPDATE public.proposals SET status = 'rejected', decided_at = now(), decided_by = 'a test',
         reject_reason = 'duplicate' WHERE id = $1`,
      [act],
    );
    return [await stateOf(ask, accepted), await stateOf(ask, act)];
  });
  expect(read.map((row) => row.decision_origin)).toStrictEqual([MANUAL, MANUAL]);
});

test.each(['gabriel_agent', 'gabriel_research', 'gabriel_app', 'gabriel_read'])(
  'the role %s cannot call the function of the rules',
  async (role) => {
    const refused = async (text: string): Promise<string> => {
      try {
        await rolledBack('superuser', (ask) => as(ask, role, () => ask(text, [randomUUID()])));
      } catch (cause) {
        return cause instanceof Error ? cause.message : String(cause);
      }
      return 'allowed';
    };
    expect(await refused('SELECT public.apply_rules($1::uuid)')).toMatch(/permission denied/u);
    expect(await refused('SELECT public.run_rules(ARRAY[$1::uuid])')).toMatch(/permission denied/u);
  },
);

test('a contradiction from authors F makes the unit wait, and one from another author is a doubt', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const waiting = await contested(ask, [name(), name()]);
    const [known, unrated] = [name(), name()];
    await rate(ask, known, 'C');
    const doubted = await contested(ask, [known, unrated]);
    return { waiting: await unitRule(ask, waiting), doubted: await unitRule(ask, doubted) };
  });
  expect(read.waiting).toBe('weak_sources');
  expect(read.doubted).toBe('doubt');
});

test('a reported claim from an author F makes the unit wait, and one from another author is a doubt', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const known = name();
    await rate(ask, known, 'C');
    const waiting = await cited(ask, {
      author: name(),
      label: label(),
      modality: 'alleges',
      ...ONE,
    });
    const doubted = await cited(ask, {
      author: known,
      label: label(),
      modality: 'alleges',
      ...TWO,
    });
    return { waiting: await unitRule(ask, waiting.act), doubted: await unitRule(ask, doubted.act) };
  });
  expect(read.waiting).toBe('weak_sources');
  expect(read.doubted).toBe('doubt');
});

test('an allegation about a named person goes to the operator, even from a source A with a check', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const doc = await document(ask);
    const act = acted(doc, author, {
      op: 'create_entity',
      modality: 'alleges',
      payload: { type: 'person', label: `Person ${randomUUID()}`, sources: [doc] },
    });
    await researched(ask, [act]);
    await check(ask, { act: act.id, citation: '', claimKey: '' });
    return { state: await stateOf(ask, act.id), rule: await ruleOf(ask, act.id) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('an unknown type goes to the operator, even from a source A with a check', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const doc = await document(ask);
    const act = acted(doc, author, {
      op: 'create_entity',
      payload: { type: 'spaceship', label: `Ship ${randomUUID()}`, sources: [doc] },
    });
    await researched(ask, [act]);
    await check(ask, { act: act.id, citation: '', claimKey: '' });
    return { state: await stateOf(ask, act.id), rule: await ruleOf(ask, act.id) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a duplicate goes to the operator, even from a source A with a check', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const fact = label();
    const one = await cited(ask, { author, label: fact, ...ONE });
    const two = await cited(ask, { author, label: fact, ...TWO });
    await check(ask, one);
    await check(ask, two);
    return { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('doubt');
});

test('a research fact waits until its second check ends', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...OWN });
    const before = { state: await stateOf(ask, one.act), rule: await ruleOf(ask, one.act) };
    await check(ask, one);
    return { before, after: await stateOf(ask, one.act) };
  });
  expect(read.before.state.status).toBe('pending');
  expect(read.before.rule).toBe('weak_sources');
  expect(read.after.status).toBe('accepted');
});

test('a source that only reports what another party says is no source A on its own record', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [reporter, other] = [name(), name()];
    await rate(ask, reporter, 'A');
    await rate(ask, other, 'C');
    const end = await ends(ask);
    // The reporter is a unit of its own, which goes to the operator. It is no source of the fact.
    const reported = await linked(ask, end, { author: reporter, modality: 'attributes', ...ONE });
    const stated = await linked(ask, end, { author: other, ...TWO });
    await check(ask, reported);
    await check(ask, stated);
    return { state: await stateOf(ask, stated.act), rule: await ruleOf(ask, stated.act) };
  });
  expect(read.state.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

// ------------------------------------------------- ADR 0042: the own record of a list ---

// The operator marks a reference author A "own record only".
const ownRecordOnly = async (ask: Ask, author: string): Promise<unknown> => {
  await rate(ask, author, 'A');
  return as(ask, 'gabriel_app', () =>
    ask('SELECT public.store_reference_scope($1) AS said', [author]),
  );
};

test('a list counts alone for its own record, and not for a claim about another party', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    const marked = await ownRecordOnly(ask, author);
    const again = await as(ask, 'gabriel_app', () =>
      ask('SELECT public.store_reference_scope($1) AS said', [author]),
    );
    const entity = await cited(ask, { author, label: label(), ...OWN });
    await check(ask, entity);
    const relation = await linked(ask, await ends(ask), { author, ...OWN });
    await check(ask, relation);
    // The listed party and its listing come in one unit, and both pass.
    const doc = await document(ask, OWN_RECORD);
    const party = randomUUID();
    const listing = randomUUID();
    const act = await held(ask, `Act ${randomUUID()}`);
    await researched(ask, [
      acted(doc, author, {
        id: party,
        op: 'create_entity',
        payload: { type: 'military_unit', label: label(), sources: [doc] },
      }),
      acted(doc, author, {
        id: listing,
        op: 'create_relation',
        payload: { type: 'designated_by', src_id: party, dst_id: act, sources: [doc] },
        names: [party, act],
      }),
    ]);
    for (const one of [party, listing]) await check(ask, { act: one, citation: '', claimKey: '' });
    return {
      marked,
      again,
      party: await stateOf(ask, party),
      listing: await stateOf(ask, listing),
      entity: await stateOf(ask, entity.act),
      relation: await stateOf(ask, relation.act),
      rule: await ruleOf(ask, relation.act),
      said: await ask(
        `SELECT public.unit_said(unit_id, 'weak_sources',
           (SELECT f.faults FROM public.unit_faults(ARRAY[unit_id]) f)) AS said
           FROM public.proposals WHERE id = $1`,
        [relation.act],
      ),
    };
  });
  expect(read.marked).toStrictEqual([{ said: 'set' }]);
  expect(read.again).toStrictEqual([{ said: 'same' }]);
  // An entity that no listing names is another party, so it waits.
  expect(read.entity.status).toBe('pending');
  expect(read.party.status).toBe('accepted');
  expect(read.listing.status).toBe('accepted');
  expect(read.relation.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
  expect(JSON.stringify(read.said)).toMatch(/counts alone only for its own record/u);
});

test('the mark "own record only" is never taken back', async () => {
  const refused = await rolledBack('superuser', async (ask) => {
    const author = name();
    await ownRecordOnly(ask, author);
    return refusal(ask, () =>
      ask('UPDATE public.author SET own_record_only = false WHERE name_key = public.name_key($1)', [
        author,
      ]),
    );
  });
  expect(refused).toMatch(/is never updated/u);
});

test.each([
  [
    'a CELEX number that starts with 0',
    'https://register.example/legal-content/EN/TXT/?uri=CELEX:02014R0833-20240625',
  ],
  [
    'an ELI address with the date of a version',
    'https://register.example/eli/reg/2014/833/2024-06-25',
  ],
])('a consolidated EU text with %s does not count alone', async (_case, uri) => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'A');
    const one = await cited(ask, { author, label: label(), ...ONE, uri });
    await check(ask, one);
    return stateOf(ask, one.act);
  });
  expect(read.status).toBe('pending');
});

// ------------------------------------------------ ADR 0042: the report of a company ---

const REPORT_PAGE =
  'Annual report 2025, with the figures of 2024. As of 31 December 2025, Holder Fund owns 51% of Issuer.';
const REPORT_DATE = '2025-12-31';

// A company of the record, with its website when one is given.
const company = async (ask: Ask, label: string, website?: string): Promise<string> => {
  const act = await as(ask, 'gabriel_app', () =>
    first(
      ask,
      `SELECT public.propose_change('create_entity', $1::jsonb, ARRAY['manual']::text[]) AS id`,
      [JSON.stringify({ type: 'company', label })],
    ),
  );
  return first(
    ask,
    `INSERT INTO public.entities (type, label, sources, promoted_from, attrs)
     VALUES ('company', $1, ARRAY['manual']::doc_id[], $2, $3::jsonb) RETURNING id`,
    [
      label,
      act,
      JSON.stringify(website === undefined ? {} : { website: { v: website, src: ['manual'] } }),
    ],
  );
};

const reportDocument = async (ask: Ask, uri: string): Promise<string> => {
  const doc = `doc_${randomUUID().slice(0, 8)}`;
  await ask(
    `SELECT public.put_document($1, 'file', $2, $3, $4, NULL, NULL, 'text/plain',
       '2026-10-07'::date)`,
    [doc, `Report ${doc}`, `raw/${doc}.txt`, uri],
  );
  await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    doc,
    JSON.stringify([REPORT_PAGE]),
    EXTRACTOR,
  ]);
  return doc;
};

// One act of the research AI: the holder owns the issuer, from the report, checked.
const owned = async (ask: Ask, doc: string, author: string, holder: string, issuer: string) => {
  const act = randomUUID();
  await researched(ask, [
    {
      ...acted(doc, author, {
        id: act,
        op: 'create_relation',
        payload: { type: 'owns', src_id: holder, dst_id: issuer, sources: [doc] },
        names: [holder, issuer],
      }),
      citations: [
        { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: REPORT_PAGE.length },
      ],
    },
  ]);
  await check(ask, { act, citation: '', claimKey: '' });
  return act;
};

const declare = (
  ask: Ask,
  doc: string,
  issuer: string,
  date = REPORT_DATE,
  words = 'December 2025',
) =>
  as(ask, 'gabriel_research', () =>
    ask('SELECT public.declare_issuer_report($1, $2::uuid, $3, $4::date, $5::jsonb) AS stored', [
      doc,
      issuer,
      'statutory',
      date,
      JSON.stringify({
        document: doc,
        text_extractor: EXTRACTOR,
        page: 1,
        start: REPORT_PAGE.indexOf(words),
        end: REPORT_PAGE.indexOf(words) + words.length,
      }),
    ]),
  );

test('a dated report of a company about its own holders passes alone, and the origin names the rule', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'www.issuer.example');
    const holder = await company(ask, `Holder ${randomUUID()}`);
    const doc = await reportDocument(ask, 'https://ir.issuer.example/reports/annual-2025.pdf');
    const act = await owned(ask, doc, author, holder, issuer);
    const before = await stateOf(ask, act);
    const stored = await declare(ask, doc, issuer);
    const again = await declare(ask, doc, issuer);
    const other = await refusal(ask, () => declare(ask, doc, issuer, '2025-06-30', '2025'));
    return {
      before,
      stored,
      again,
      other,
      after: await stateOf(ask, act),
      label: await ask('SELECT origin_label FROM api.proposal WHERE id = $1', [act]),
    };
  });
  expect(read.before.status).toBe('pending');
  expect(read.stored).toStrictEqual([{ stored: true }]);
  expect(read.again).toStrictEqual([{ stored: false }]);
  expect(read.other).toMatch(/declared already/u);
  expect(read.after).toMatchObject({ status: 'accepted', decided_by: 'rule self_report v1' });
  expect(read.after.decision_origin).toBe(
    `rule self_report v1 (report of ${REPORT_DATE}; fact digits: 3)`,
  );
  expect(read.label).toStrictEqual([
    {
      origin_label: expect.stringMatching(
        new RegExp(
          `^Accepted by rule self_report v1 — reported by the company itself, in its report of ` +
            `${REPORT_DATE} — no person read it, on \\d{4}-\\d{2}-\\d{2}$`,
          'u',
        ),
      ) as unknown,
    },
  ]);
});

test('a report that is too old, a fact about another company, or a stake of the company does not pass alone', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const holder = await company(ask, `Holder ${randomUUID()}`);
    const third = await company(ask, `Third ${randomUUID()}`);
    const oldDoc = await reportDocument(ask, 'https://issuer.example/old.pdf');
    const old = await owned(ask, oldDoc, author, holder, issuer);
    await declare(ask, oldDoc, issuer, '2024-06-30', '2024');
    const otherDoc = await reportDocument(ask, 'https://issuer.example/new.pdf');
    const another = await owned(ask, otherDoc, author, holder, third);
    await declare(ask, otherDoc, issuer);
    const stakeDoc = await reportDocument(ask, 'https://issuer.example/stakes.pdf');
    const stake = await owned(ask, stakeDoc, author, issuer, third);
    await declare(ask, stakeDoc, issuer);
    return {
      old: await stateOf(ask, old),
      another: await stateOf(ask, another),
      stake: await stateOf(ask, stake),
    };
  });
  expect(read.old.status).toBe('pending');
  expect(read.another.status).toBe('pending');
  expect(read.stake.status).toBe('pending');
});

// One unit of the research AI from the report: a new holder and the relation to the issuer.
const newHolder = async (
  ask: Ask,
  doc: string,
  author: string,
  issuer: string,
  attrs?: Record<string, unknown>,
) => {
  const holder = randomUUID();
  const relation = randomUUID();
  const span = [
    { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: REPORT_PAGE.length },
  ];
  await researched(ask, [
    {
      ...acted(doc, author, {
        id: holder,
        op: 'create_entity',
        payload: {
          type: 'company',
          label: `Holder Fund ${randomUUID()}`,
          sources: [doc],
          ...(attrs === undefined ? {} : { attrs }),
        },
      }),
      citations: span,
    },
    {
      ...acted(doc, author, {
        id: relation,
        op: 'create_relation',
        payload: { type: 'owns', src_id: holder, dst_id: issuer, sources: [doc] },
        names: [holder, issuer],
      }),
      citations: span,
    },
  ]);
  for (const one of [holder, relation]) await check(ask, { act: one, citation: '', claimKey: '' });
  return { holder, relation };
};

test('a new holder with only its name passes with its relation, and a holder with values does not', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const bareDoc = await reportDocument(ask, 'https://issuer.example/bare.pdf');
    const bare = await newHolder(ask, bareDoc, author, issuer);
    await declare(ask, bareDoc, issuer);
    const emptyDoc = await reportDocument(ask, 'https://issuer.example/empty.pdf');
    const empty = await newHolder(ask, emptyDoc, author, issuer, {});
    await declare(ask, emptyDoc, issuer);
    const fullDoc = await reportDocument(ask, 'https://issuer.example/full.pdf');
    const full = await newHolder(ask, fullDoc, author, issuer, {
      country: { v: 'CY', src: [fullDoc] },
    });
    await declare(ask, fullDoc, issuer);
    return {
      bare: await stateOf(ask, bare.holder),
      bareRelation: await stateOf(ask, bare.relation),
      empty: await stateOf(ask, empty.holder),
      emptyRelation: await stateOf(ask, empty.relation),
      full: await stateOf(ask, full.holder),
      fullRelation: await stateOf(ask, full.relation),
    };
  });
  expect(read.bare).toMatchObject({ status: 'accepted', decided_by: 'rule self_report v1' });
  expect(read.bareRelation.status).toBe('accepted');
  expect(read.empty).toMatchObject({ status: 'accepted', decided_by: 'rule self_report v1' });
  expect(read.emptyRelation.status).toBe('accepted');
  expect(read.full.status).toBe('pending');
  expect(read.fullRelation.status).toBe('pending');
});

test('the declaration refuses a press page, and a page on a shared host outside the path of the company', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const press = await reportDocument(ask, 'https://issuer.example/press/annual.pdf');
    const shared = await company(
      ask,
      `Shared ${randomUUID()}`,
      'https://disclosure.example/portal/company?id=7',
    );
    const other = await reportDocument(ask, 'https://disclosure.example/portal/files/other.pdf');
    const next = await reportDocument(ask, 'https://disclosure.example/portal/company?id=70');
    const own = await reportDocument(
      ask,
      'https://www.disclosure.example/portal/company?id=7&file=2025.pdf',
    );
    return {
      press: await refusal(ask, () => declare(ask, press, issuer)),
      other: await refusal(ask, () => declare(ask, other, shared)),
      next: await refusal(ask, () => declare(ask, next, shared)),
      own: await declare(ask, own, shared),
    };
  });
  expect(read.press).toMatch(/press release or a news page/u);
  expect(read.other).toMatch(/not on a website of the company/u);
  expect(read.next).toMatch(/not on a website of the company/u);
  expect(read.own).toStrictEqual([{ stored: true }]);
});

test('the declaration refuses a copy on another site, a company with no website, and a passage with no year', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const bare = await company(ask, `Bare ${randomUUID()}`);
    const copy = await reportDocument(ask, 'https://news.example/issuer-report.pdf');
    const own = await reportDocument(ask, 'https://issuer.example/annual.pdf');
    return {
      copy: await refusal(ask, () => declare(ask, copy, issuer)),
      bare: await refusal(ask, () => declare(ask, own, bare)),
      year: await refusal(ask, () => declare(ask, own, issuer, REPORT_DATE, 'Holder Fund')),
      future: await refusal(ask, () => declare(ask, own, issuer, '2026-11-30', '2025')),
    };
  });
  expect(read.copy).toMatch(/not on a website of the company/u);
  expect(read.bare).toMatch(/not on a website of the company/u);
  expect(read.year).toMatch(/does not hold the year 2025/u);
  expect(read.future).toMatch(/on or before the retrieval/u);
});

test('a rejected relation frees the rest of its unit through the rules', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const strong = name();
    const weak = name();
    await rate(ask, strong, 'A');
    await rate(ask, weak, 'E');
    const own = await document(ask, OWN_RECORD);
    const other = await document(ask, 'https://other.example/page');
    const parent = await held(ask, `Parent ${randomUUID()}`);
    const entity = randomUUID();
    const relation = randomUUID();
    await researched(ask, [
      acted(own, strong, {
        id: entity,
        op: 'create_entity',
        payload: { type: 'military_unit', label: label(), sources: [own] },
      }),
      acted(other, weak, {
        id: relation,
        op: 'create_relation',
        payload: { type: 'subordinate_to', src_id: entity, dst_id: parent, sources: [other] },
        names: [entity, parent],
      }),
    ]);
    for (const one of [entity, relation])
      await check(ask, { act: one, citation: '', claimKey: '' });
    const before = await stateOf(ask, entity);
    await ask("SELECT public.reject_relation($1::uuid, 'wrong_value', NULL, 'a test')", [relation]);
    return { before, after: await stateOf(ask, entity) };
  });
  expect(read.before.status).toBe('pending');
  expect(read.after).toMatchObject({ status: 'accepted', decided_by: 'rule strong_sources v1' });
});

// --------------------------------------------- ADR 0043: the own website of a company ---

const OWN_PAGE = 'Annual report 2025 of the company. The company publishes its disclosures online.';
const MOEX_PAGE = 'Issuer card. The issuer publishes its disclosures at issuer.example since 2010.';

interface WebsiteSource {
  readonly author: string;
  readonly uri: string;
  readonly text: string;
  readonly title?: string;
  readonly key?: string;
  readonly value?: string;
}

// One act of the research AI that gives a value of a company, from one page, checked.
const stated = async (ask: Ask, issuer: string, source: WebsiteSource): Promise<string> => {
  const doc = `doc_${randomUUID().slice(0, 8)}`;
  await ask(
    `SELECT public.put_document($1, 'file', $2, $3, $4, NULL, NULL, 'text/plain',
       '2026-10-07'::date)`,
    [doc, source.title ?? `Page ${doc}`, `raw/${doc}.txt`, source.uri],
  );
  await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    doc,
    JSON.stringify([source.text]),
    EXTRACTOR,
  ]);
  const act = randomUUID();
  await researched(ask, [
    {
      ...acted(doc, source.author, {
        id: act,
        op: 'update_attrs',
        target_kind: 'entity',
        target_id: issuer,
        payload: {
          attrs: { [source.key ?? 'website']: { v: source.value ?? 'issuer.example', src: [doc] } },
        },
      }),
      citations: [
        { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: source.text.length },
      ],
    },
  ]);
  await check(ask, { act, citation: '', claimKey: '' });
  return act;
};

// A company of the record, the act of the company from its own report, and the act of a second
// author. The name of the company is the name of the first author.
const confirmed = async (
  ask: Ask,
  own: Partial<WebsiteSource>,
  second: Partial<WebsiteSource> & { readonly letter?: string },
) => {
  const issuerName = `Issuer ${randomUUID()}`;
  const other = `Moscow Exchange ${randomUUID()}`;
  await rate(ask, issuerName, 'D');
  await rate(ask, other, second.letter ?? 'C');
  const issuer = await company(ask, issuerName);
  const first = await stated(ask, issuer, {
    author: issuerName,
    uri: 'https://ir.issuer.example/reports/annual-2025.pdf',
    title: 'Annual report 2025',
    text: OWN_PAGE,
    ...own,
  });
  const late = await stated(ask, issuer, {
    author: other,
    uri: 'https://www.moex.com/ru/issue/card-1',
    text: MOEX_PAGE,
    ...second,
  });
  return { issuer, other, first, late };
};

// The two acts state one fact, so the first act that a rule writes closes the other as its twin.
test('the website that the company states in its report passes with a second author that names the host', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const made = await confirmed(ask, {}, {});
    const [accepted] = z
      .array(z.object({ id: z.uuid() }))
      .parse(
        await ask(
          "SELECT id FROM public.proposals WHERE id = ANY ($1::uuid[]) AND status = 'accepted'",
          [[made.first, made.late]],
        ),
      );
    if (accepted === undefined) throw new Error('no act of the fact is accepted');
    return {
      other: made.other,
      accepted: await stateOf(ask, accepted.id),
      twin: await stateOf(ask, accepted.id === made.first ? made.late : made.first),
      website: await ask(
        "SELECT e.attrs->'website'->'v' AS v FROM public.entities e WHERE e.id = $1",
        [made.issuer],
      ),
      label: await ask('SELECT origin_label FROM api.proposal WHERE id = $1', [accepted.id]),
    };
  });
  expect(read.accepted).toMatchObject({ status: 'accepted', decided_by: 'rule own_website v1' });
  expect(read.accepted.decision_origin).toBe(
    `rule own_website v1 (confirmed by ${read.other}; fact digits: 1)`,
  );
  expect(read.twin).toMatchObject({ status: 'rejected', reject_reason: 'duplicate' });
  expect(read.website).toStrictEqual([{ v: 'issuer.example' }]);
  expect(read.label).toStrictEqual([
    {
      origin_label: expect.stringMatching(
        new RegExp(
          `^Accepted by rule own_website v1 — website stated by the company and confirmed by ` +
            `${read.other} — no person read it, on \\d{4}-\\d{2}-\\d{2}$`,
          'u',
        ),
      ) as unknown,
    },
  ]);
});

// An issuer card or a register entry gives the website only as a link; a press page names it in words.
test.each<[string, Partial<WebsiteSource>]>([
  [
    'an issuer card on moex.com that links the host',
    { text: 'Issuer card. Website: [https://issuer.example](https://issuer.example)' },
  ],
  [
    'a card on e-disclosure that links a page of the host after www.',
    {
      uri: 'https://www.e-disclosure.ru/portal/company.aspx?id=1',
      text: 'Card of the issuer. Website: [http://www.issuer.example/investors/info/](http://www.issuer.example/investors/info/)',
    },
  ],
  [
    'an issuer card that links the host at the end of a sentence',
    { text: 'Issuer card. Website: https://issuer.example. Phone: none.' },
  ],
  [
    'a press page that names the host after www. in words',
    {
      uri: 'https://www.interfax.ru/business/3',
      text: 'The issuer publishes its disclosures at www.issuer.example since 2010.',
    },
  ],
])('%s confirms the website by the rule own_website', async (_case, second) => {
  const read = await rolledBack('superuser', async (ask) => {
    const made = await confirmed(ask, {}, second);
    return ask(
      "SELECT count(*)::int AS n FROM public.proposals WHERE id = ANY ($1::uuid[]) AND status = 'accepted' AND decided_by = 'rule own_website v1'",
      [[made.first, made.late]],
    );
  });
  expect(read).toStrictEqual([{ n: 1 }]);
});

test.each<[string, Partial<WebsiteSource>, Partial<WebsiteSource> & { letter?: string }]>([
  [
    'a filing on e-disclosure and an Interfax article, one author',
    { uri: 'https://www.e-disclosure.ru/portal/files/annual-2025.pdf', value: 'e-disclosure.ru' },
    {
      uri: 'https://www.interfax.ru/business/1',
      text: 'The issuer files its reports on e-disclosure.ru, the disclosure host of the group.',
      value: 'e-disclosure.ru',
    },
  ],
  [
    'a press page that names the host only in a link',
    {},
    {
      uri: 'https://www.interfax.ru/business/2',
      text: 'The issuer said: [link](https://issuer.example/) and https://issuer.example/en',
    },
  ],
  [
    'a press release on moex.com that links the host',
    {},
    {
      uri: 'https://www.moex.com/n1/press-release',
      title: 'Press release',
      text: 'The issuer joins the list. Website: https://issuer.example/',
    },
  ],
  [
    'an issuer card that links a longer host',
    {},
    { text: 'Issuer card. Website: https://issuer.example.evil.example/' },
  ],
  [
    'an issuer card that links another host',
    {},
    { text: 'Issuer card. Website: [https://other.example](https://other.example)' },
  ],
  [
    'a second excerpt that names a page of the host',
    {},
    { text: 'Issuer card. The issuer publishes its disclosures at issuer.example/ru since 2010.' },
  ],
  [
    'a second excerpt that names a longer host',
    {},
    { text: 'Issuer card. The issuer publishes its disclosures at issuer.example.org since 2010.' },
  ],
  ['a report on another host', { uri: 'https://reports.example/issuer/annual-2025.pdf' }, {}],
  [
    'a press release of the company',
    { uri: 'https://issuer.example/press/annual-2025', title: 'Press release: annual results' },
    {},
  ],
  [
    'a page of the company that is no report',
    { uri: 'https://issuer.example/about', title: 'About us' },
    {},
  ],
  ['a second author below C', {}, { letter: 'D' }],
  ['a website with a path', { value: 'issuer.example/ru' }, { value: 'issuer.example/ru' }],
  ['an attribute that is not the website', { key: 'homepage' }, { key: 'homepage' }],
])('%s does not pass by the rule own_website', async (_case, own, second) => {
  const read = await rolledBack('superuser', async (ask) => {
    const made = await confirmed(ask, own, second);
    return { first: await stateOf(ask, made.first), rule: await ruleOf(ask, made.first) };
  });
  expect(read.first.status).toBe('pending');
  expect(read.rule).toBe('weak_sources');
});

test('the rule own_website needs the company as the author of its report', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const [one, two] = [name(), name()];
    await rate(ask, one, 'C');
    await rate(ask, two, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`);
    const first = await stated(ask, issuer, {
      author: one,
      uri: 'https://ir.issuer.example/reports/annual-2025.pdf',
      title: 'Annual report 2025',
      text: OWN_PAGE,
    });
    await stated(ask, issuer, {
      author: two,
      uri: 'https://www.moex.com/ru/issue/card-2',
      text: MOEX_PAGE,
    });
    return stateOf(ask, first);
  });
  expect(read.status).toBe('pending');
});

// ------------------------------------- ADR 0043: the own release of a company ---

const RELEASE_PAGE =
  'Shareholder structure. As of 1 November 2025, Holder Fund owns 51% of Issuer. ' +
  'Revenue under IFRS for 2025 was 120 billion roubles. The list is dated 01.11.2025. ' +
  'An older list is dated 11.01.2025.';
const RELEASE_DATE = '2025-11-01';

const releaseDocument = async (ask: Ask, uri: string): Promise<string> => {
  const doc = `doc_${randomUUID().slice(0, 8)}`;
  await ask(
    `SELECT public.put_document($1, 'file', $2, $3, $4, NULL, NULL, 'text/plain',
       '2026-10-07'::date)`,
    [doc, `Results ${doc}`, `raw/${doc}.txt`, uri],
  );
  await ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    doc,
    JSON.stringify([RELEASE_PAGE]),
    EXTRACTOR,
  ]);
  return doc;
};

const declareRelease = (ask: Ask, doc: string, issuer: string, words = '1 November 2025') =>
  as(ask, 'gabriel_research', () =>
    ask('SELECT public.declare_issuer_report($1, $2::uuid, $3, $4::date, $5::jsonb) AS stored', [
      doc,
      issuer,
      'release',
      RELEASE_DATE,
      JSON.stringify({
        document: doc,
        text_extractor: EXTRACTOR,
        page: 1,
        start: RELEASE_PAGE.indexOf(words),
        end: RELEASE_PAGE.indexOf(words) + words.length,
      }),
    ]),
  );

// One act of the research AI from the release, checked.
const fromRelease = async (
  ask: Ask,
  doc: string,
  author: string,
  extra: Record<string, unknown>,
) => {
  const act = randomUUID();
  await researched(ask, [
    {
      ...acted(doc, author, { id: act, ...extra }),
      citations: [
        { document: doc, text_extractor: EXTRACTOR, page: 1, start: 0, end: RELEASE_PAGE.length },
      ],
    },
  ]);
  await check(ask, { act, citation: '', claimKey: '' });
  return act;
};

const relation = (doc: string, type: string, src: string, dst: string) => ({
  op: 'create_relation',
  payload: { type, src_id: src, dst_id: dst, sources: [doc] },
  names: [src, dst],
});

const figure = (issuer: string, measure: string, method: string) => ({
  op: 'create_observation',
  payload: {
    measure,
    value: 120,
    unit: 'RUB bn',
    period: '2025',
    reporter: 'RU',
    method,
    publisher: 'Issuer',
    subject_id: issuer,
  },
});

test('a direct holder in a dated release of the company passes, and the label never says owner', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const holder = await company(ask, `Holder ${randomUUID()}`);
    const doc = await releaseDocument(ask, 'https://issuer.example/press/shareholders-2025');
    const act = await fromRelease(ask, doc, author, relation(doc, 'owns', holder, issuer));
    const before = await stateOf(ask, act);
    const stored = await declareRelease(ask, doc, issuer);
    return {
      before,
      stored,
      after: await stateOf(ask, act),
      label: await ask('SELECT origin_label FROM api.proposal WHERE id = $1', [act]),
    };
  });
  expect(read.before.status).toBe('pending');
  expect(read.stored).toStrictEqual([{ stored: true }]);
  expect(read.after).toMatchObject({ status: 'accepted', decided_by: 'rule own_release v1' });
  expect(read.after.decision_origin).toBe(
    `rule own_release v1 (release of ${RELEASE_DATE}; direct holder; fact digits: 3)`,
  );
  expect(read.label).toStrictEqual([
    {
      origin_label: expect.stringMatching(
        new RegExp(
          `^Accepted by rule own_release v1 — direct holder named by the company, reported by ` +
            `the company itself, ${RELEASE_DATE} — no person read it, on \\d{4}-\\d{2}-\\d{2}$`,
          'u',
        ),
      ) as unknown,
    },
  ]);
});

test('a release gives the revenue as an IFRS line item, and never an adjusted figure, EBITDA, the board or a stake', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const person = await company(ask, `Board ${randomUUID()}`);
    const third = await company(ask, `Third ${randomUUID()}`);
    const doc = await releaseDocument(ask, 'https://issuer.example/investors/results-2025');
    const acts = {
      revenue: await fromRelease(ask, doc, author, figure(issuer, 'revenue', 'IFRS, consolidated')),
      adjusted: await fromRelease(
        ask,
        doc,
        author,
        figure(issuer, 'net_income', 'IFRS, adjusted for one-off items'),
      ),
      ebitda: await fromRelease(ask, doc, author, figure(issuer, 'ebitda', 'IFRS')),
      noStandard: await fromRelease(ask, doc, author, figure(issuer, 'net_profit', 'as reported')),
      nonIfrs: await fromRelease(
        ask,
        doc,
        author,
        figure(issuer, 'revenue', 'non\u2011IFRS measure'),
      ),
      exVat: await fromRelease(
        ask,
        doc,
        author,
        figure(issuer, 'net_income', 'RAS, exclusive of VAT'),
      ),
      board: await fromRelease(ask, doc, author, relation(doc, 'acts_for', person, issuer)),
      stake: await fromRelease(ask, doc, author, relation(doc, 'owns', issuer, third)),
    };
    await declareRelease(ask, doc, issuer);
    const states: Record<string, string> = {};
    for (const [key, act] of Object.entries(acts)) states[key] = (await stateOf(ask, act)).status;
    return { states, revenue: await stateOf(ask, acts.revenue) };
  });
  expect(read.states).toStrictEqual({
    revenue: 'accepted',
    adjusted: 'pending',
    ebitda: 'pending',
    noStandard: 'pending',
    nonIfrs: 'pending',
    exVat: 'accepted',
    board: 'pending',
    stake: 'pending',
  });
  expect(read.revenue.decision_origin).toBe(
    `rule own_release v1 (release of ${RELEASE_DATE}; fact digits: 3)`,
  );
});

test('a statutory report of the same date or later wins over a release', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const author = name();
    await rate(ask, author, 'C');
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const holder = await company(ask, `Holder ${randomUUID()}`);
    await declare(ask, await reportDocument(ask, 'https://issuer.example/annual-2025.pdf'), issuer);
    const doc = await releaseDocument(ask, 'https://issuer.example/investors/holders');
    const act = await fromRelease(ask, doc, author, relation(doc, 'controls', holder, issuer));
    await declareRelease(ask, doc, issuer);
    return stateOf(ask, act);
  });
  expect(read.status).toBe('pending');
});

test('the declaration of a release needs the day of its date in the passage, and the host of the company', async () => {
  const read = await rolledBack('superuser', async (ask) => {
    const issuer = await company(ask, `Issuer ${randomUUID()}`, 'https://issuer.example/');
    const own = await releaseDocument(ask, 'https://issuer.example/press/holders');
    const copy = await releaseDocument(ask, 'https://news.example/issuer-holders');
    return {
      day: await refusal(ask, () => declareRelease(ask, own, issuer, 'November 2025')),
      swapped: await refusal(ask, () => declareRelease(ask, own, issuer, '11.01.2025')),
      digits: await declareRelease(
        ask,
        await releaseDocument(ask, 'https://issuer.example/investors/list'),
        issuer,
        '01.11.2025',
      ),
      copy: await refusal(ask, () => declareRelease(ask, copy, issuer)),
      statutory: await refusal(ask, () =>
        as(ask, 'gabriel_research', () =>
          ask('SELECT public.declare_issuer_report($1, $2::uuid, $3, $4::date, $5::jsonb)', [
            own,
            issuer,
            'statutory',
            RELEASE_DATE,
            JSON.stringify({
              document: own,
              text_extractor: EXTRACTOR,
              page: 1,
              start: RELEASE_PAGE.indexOf('1 November 2025'),
              end: RELEASE_PAGE.indexOf('1 November 2025') + 15,
            }),
          ]),
        ),
      ),
    };
  });
  expect(read.day).toMatch(/does not write its "as of" date/u);
  expect(read.swapped).toMatch(/does not write its "as of" date/u);
  expect(read.digits).toStrictEqual([{ stored: true }]);
  expect(read.copy).toMatch(/not on a website of the company/u);
  expect(read.statutory).toMatch(/press release or a news page/u);
});
