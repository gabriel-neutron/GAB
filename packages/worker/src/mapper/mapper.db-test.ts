import { createHash } from 'node:crypto';

import type { RawObject } from '@gab/store';
import { CATALOGUE } from '@gab/tools/catalogue';
import { readCsv } from '@gab/tools/csv';
import { callTool } from '@gab/tools/tool';
import { Pool, type PoolClient } from 'pg';
import { afterAll, expect, test } from 'vitest';
import { z } from 'zod';

import { roleAddress } from '../address.ts';
import type { RunnerAgent } from '../agents.ts';
import { makeLoader } from '../loader/loader.ts';
import type { MapperConfig } from '../reader-config.ts';
import { completionOf, depsOf, routerOf, READER, type StubRouter } from '../runner-fixture.ts';
import { openRunner, type Step } from '../runner.ts';
import { makeMapper } from './mapper.ts';

// Departure: each test runs in one transaction that rolls back, on one connection that signs as
// the owner to seed and to read, as gabriel_app to promote, and as gabriel_agent while the runner
// works.
z.object({ GABRIEL_DATABASE: z.literal('gabriel_test') }).parse(process.env);
const pool = new Pool({
  connectionString: roleAddress('gabriel', 'POSTGRES_PASSWORD'),
  max: 2,
});

afterAll(async () => {
  await pool.end();
});

const LIST = 'doc_mapper_list';
const SECOND = 'doc_mapper_second';
const TEXT_SET = 'csv-fixture@1';

const NEW_IMO = '9100009';
const KNOWN_IMO = '9100011';
const SPARE_IMO = '9100023';
const OWNER = 'C-100';

const HEADER = 'Vessel Name,IMO No.,Flag State,Owner Number,Notes';

// Four rows. The first is new, the second has a bad check digit, the third has no name, and the
// fourth is a hull that the record holds, owned by a company that the record holds.
const ROWS = [
  `"Nayara Star",${NEW_IMO},Panama,${OWNER},"first, quoted"`,
  'Bad Hull,1234568,Liberia,,',
  `,${SPARE_IMO},Malta,,`,
  `Known Hull,${KNOWN_IMO},Togo,${OWNER},`,
];

const LIST_TEXT = [HEADER, ...ROWS].join('\r\n') + '\r\n';

const SECOND_TEXT = [HEADER, `Other Hull,${SPARE_IMO},Malta,,`].join('\n');

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

const HEADER_SIG = sha256(JSON.stringify(HEADER.split(',')));

const codePoints = (text: string): number => Array.from(text).length;

/** Where a row of the list starts and ends, in code points of the page. */
const spanOf = (index: number): { start: number; end: number } => {
  const before = [HEADER, ...ROWS.slice(0, index)].map((line) => line + '\r\n').join('');
  const start = codePoints(before);
  return { start, end: start + codePoints(ROWS[index] ?? '') };
};

const CONFIG: MapperConfig = { model: READER, tokenCap: 10_000 };

// What the model gives. Code adds the signature of the header.
const DRAFT = {
  table: 'list.csv',
  modality: 'asserts',
  rows: {
    entity_type: 'vessel',
    label: 'Vessel Name',
    lookup: [{ key: 'imo', column: 'IMO No.' }],
    attrs: {
      imo: { column: 'IMO No.', cast: { type: 'identifier' } },
      flag: { column: 'Flag State', cast: { type: 'text' } },
    },
  },
  relations: [
    {
      type: 'owns',
      row_is: 'dst',
      other: { key: 'imo_company_number', column: 'Owner Number' },
      other_type: 'company',
    },
  ],
};

const answerOf = (draft: unknown): Response => completionOf(JSON.stringify({ mapping: draft }));

const mapperAnswers = (): StubRouter => routerOf(() => answerOf(DRAFT));

const noModel = (): StubRouter =>
  routerOf(() => {
    throw new Error('the model was asked, and this test asks none');
  });

const PUT = `SELECT public.put_document($1, 'url', 'A list of hulls', $2, $3, NULL, $4, $5,
  '2026-10-01'::date)`;

const OLDEST = "UPDATE public.jobs SET created_at = '1970-01-01' WHERE id = $1";

const one = z.array(z.object({ id: z.string().min(1) })).length(1);

const jobRow = z.object({
  status: z.string(),
  kind: z.string(),
  mapping: z.uuid().nullable(),
  failure_reason: z.string().nullable(),
});

interface Held {
  readonly client: PoolClient;
  readonly stored: RawObject[];
  readonly ask: (text: string, values?: unknown[]) => Promise<unknown[]>;
  readonly idOf: (text: string, values?: unknown[]) => Promise<string>;
  readonly job: (id: string) => Promise<z.infer<typeof jobRow>>;
  readonly step: (agent: RunnerAgent, router: StubRouter) => Promise<Step>;
  readonly asApp: <T>(work: () => Promise<T>) => Promise<T>;
  readonly asResearch: <T>(work: () => Promise<T>) => Promise<T>;
}

const inTransaction = async (work: (held: Held) => Promise<void>): Promise<void> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // A test turns the freeze trigger off with ALTER TABLE, which takes a SHARE ROW EXCLUSIVE lock
    // on the proposals. Taken after an insert, that lock waits for each other writer, and two
    // test files that do so wait for each other (40P01). Each transaction takes it first.
    await client.query('LOCK TABLE public.proposals IN SHARE ROW EXCLUSIVE MODE');
    const ask = async (text: string, values: unknown[] = []): Promise<unknown[]> => {
      const found: { rows: unknown[] } = await client.query(text, values);
      return found.rows;
    };
    const idOf = async (text: string, values: unknown[] = []): Promise<string> =>
      one.parse(await ask(text, values))[0]?.id ?? '';
    const asRole = async <T>(role: string, inner: () => Promise<T>): Promise<T> => {
      await client.query(`SET LOCAL SESSION AUTHORIZATION ${role}`);
      try {
        return await inner();
      } finally {
        await client.query('RESET SESSION AUTHORIZATION');
      }
    };
    const job = async (id: string) =>
      jobRow.parse(
        (
          await ask('SELECT status, kind, mapping, failure_reason FROM public.jobs WHERE id = $1', [
            id,
          ])
        )[0],
      );
    const step = async (agent: RunnerAgent, router: StubRouter): Promise<Step> => {
      const { deps } = depsOf(client, [agent], router);
      return asRole('gabriel_agent', async () => (await openRunner(deps)).step());
    };
    await work({
      client,
      stored: [],
      ask,
      idOf,
      job,
      step,
      asApp: (inner) => asRole('gabriel_app', inner),
      asResearch: (inner) => asRole('gabriel_research', inner),
    });
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
};

const storeOf = (held: Held) => ({
  put: (object: RawObject): Promise<string> => {
    held.stored.push(object);
    return Promise.resolve(object.key);
  },
});

const storeDocument = async (
  held: Held,
  id: string,
  uri: string,
  text: string,
  mime = 'text/csv',
): Promise<void> => {
  await held.ask(PUT, [id, `raw/${id}.csv`, uri, sha256(text), mime]);
  await held.ask('SELECT public.put_document_text($1, $2::jsonb, $3)', [
    id,
    JSON.stringify([text]),
    TEXT_SET,
  ]);
};

const seedDocument = async (
  held: Held,
  id: string,
  uri: string,
  text: string,
  mime = 'text/csv',
): Promise<string> => {
  await storeDocument(held, id, uri, text, mime);
  const job = await held.idOf("SELECT public.enqueue_job($1, 'map_structured') AS id", [id]);
  await held.ask(OLDEST, [job]);
  return job;
};

// An act is never decided by the transaction that proposed it, and each test runs in one
// transaction that rolls back. The test dates the proposal back with the freeze trigger off, as
// the test of a legacy act does, and the rollback turns the trigger on again.
const fromAnEarlierTransaction = async (held: Held, id: string): Promise<void> => {
  await held.ask('ALTER TABLE public.proposals DISABLE TRIGGER proposals_append_only');
  await held.ask("UPDATE public.proposals SET xact = '1'::xid8 WHERE id = $1", [id]);
  await held.ask('ALTER TABLE public.proposals ENABLE ALWAYS TRIGGER proposals_append_only');
};

const promote = async (held: Held, id: string): Promise<string> => {
  await fromAnEarlierTransaction(held, id);
  return held.asApp(() => held.idOf("SELECT public.promote_unit($1::uuid, 'a test') AS id", [id]));
};

/** An entity in the record, promoted from an act of the operator. */
const recorded = async (
  held: Held,
  type: string,
  label: string,
  attrs: Record<string, string>,
): Promise<string> => {
  const act = await held.asApp(() =>
    held.idOf(
      `SELECT public.propose_change('create_entity', $1::jsonb, ARRAY['manual']::text[]) AS id`,
      [
        JSON.stringify({
          type,
          label,
          attrs: Object.fromEntries(
            Object.entries(attrs).map(([key, v]) => [key, { v, src: ['manual'] }]),
          ),
        }),
      ],
    ),
  );
  return promote(held, act);
};

const mappingRows = z.array(
  z.object({
    id: z.uuid(),
    src: z.array(z.string()),
    target_kind: z.null(),
    model_call_id: z.uuid(),
    payload: z.looseObject({ header_sig: z.string(), table: z.string() }),
  }),
);

const mappingsOf = async (held: Held, document: string) =>
  mappingRows.parse(
    await held.ask(
      `SELECT id, src::text[] AS src, target_kind, model_call_id, payload
         FROM public.proposals WHERE op = 'map_document' AND $1 = ANY (src::text[])`,
      [document],
    ),
  );

const loadedRows = z.array(
  z.object({
    op: z.string(),
    target_id: z.uuid().nullable(),
    label: z.string().nullable(),
    src: z.array(z.string()),
    model_call_id: z.uuid(),
    batch_id: z.uuid().nullable(),
    start: z.number(),
    end: z.number(),
    passage: z.string(),
  }),
);

// Each act of a load, with the passage that its citation names in the stored page.
const loadedOf = async (held: Held, document: string) =>
  loadedRows.parse(
    await held.ask(
      `SELECT p.op, p.target_id, p.payload ->> 'label' AS label, p.src::text[] AS src,
              p.model_call_id, p.batch_id, c.start, c."end",
              substr(t.text, c.start + 1, c."end" - c.start) AS passage
         FROM public.proposals p
         JOIN public.citation c ON c.claim_id = p.id
         JOIN public.document_text t
           ON (t.document_id, t.extractor, t.page) = (c.doc_id, c.text_extractor, c.page)
        WHERE p.op <> 'map_document' AND $1 = ANY (p.src::text[]) AND p.author_role = 'gabriel_agent'
        ORDER BY c.start, p.op DESC`,
      [document],
    ),
  );

const reportRows = z.array(z.object({ id: z.string(), title: z.string(), s3_key: z.string() }));

const reportsOf = async (held: Held, document: string) =>
  reportRows.parse(
    await held.ask(
      `SELECT id, title, s3_key FROM public.documents
        WHERE kind = 'report' AND title LIKE '%' || $1 || '%' ORDER BY id`,
      [document],
    ),
  );

const COUNTS = `SELECT (SELECT count(*) FROM public.entities)::int AS entities,
  (SELECT count(*) FROM public.relations)::int AS relations`;

const callsOf = async (held: Held, job: string): Promise<number> =>
  z
    .array(z.object({ n: z.number() }))
    .parse(
      await held.ask('SELECT count(*)::int AS n FROM public.model_call WHERE job_id = $1', [job]),
    )[0]?.n ?? -1;

interface Mapped {
  readonly mapping: string;
  readonly load: string;
  readonly known: string;
  readonly owner: string;
}

/** The list, mapped by the model and promoted by the operator. Its load waits in the queue, and a
 * test that runs it makes it the oldest job first. */
const mappedList = async (held: Held): Promise<Mapped> => {
  const known = await recorded(held, 'vessel', 'Known Hull', { imo: KNOWN_IMO });
  const owner = await recorded(held, 'company', 'Owner Company', { imo_company_number: OWNER });
  const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
  expect(await held.step(makeMapper(CONFIG), mapperAnswers())).toStrictEqual({ did: 'done', job });
  const [mapping] = await mappingsOf(held, LIST);
  if (mapping === undefined) throw new Error('the mapper proposed no mapping');
  return { mapping: mapping.id, load: await promote(held, mapping.id), known, owner };
};

test('a list whose header does not match gives one map_document act from the model', async () => {
  await inTransaction(async (held) => {
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
    const bodies: string[] = [];
    const watched = routerOf((_call, body) => {
      bodies.push(body);
      return answerOf(DRAFT);
    });

    expect(await held.step(makeMapper(CONFIG), watched)).toStrictEqual({ did: 'done', job });

    const made = await mappingsOf(held, LIST);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      src: [LIST],
      target_kind: null,
      payload: { header_sig: HEADER_SIG, table: 'list.csv' },
    });
    expect(watched.chats()).toBe(1);
    // The model reads the header and the rows, as the sample tool gives them.
    expect(bodies[0]).toContain('Vessel Name');
    expect(bodies[0]).toContain('Nayara Star');
  });
});

test('a mapping that names a column the header lacks goes back to the model once', async () => {
  await inTransaction(async (held) => {
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
    const wrong = { ...DRAFT, rows: { ...DRAFT.rows, label: 'Name of the vessel' } };
    const bodies: string[] = [];
    const router = routerOf((call, body) => {
      bodies.push(body);
      return answerOf(call === 1 ? wrong : DRAFT);
    });

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'done', job });

    expect(router.chats()).toBe(2);
    expect(bodies[1]).toContain('the column \\"Name of the vessel\\" is not in the header');
    expect(await mappingsOf(held, LIST)).toHaveLength(1);
  });
});

test('a mapping that the tool refuses two times fails the job with the sentence of the tool', async () => {
  await inTransaction(async (held) => {
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
    const wrong = { ...DRAFT, rows: { ...DRAFT.rows, label: 'Name of the vessel' } };
    const router = routerOf(() => answerOf(wrong));

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'failed', job });

    expect((await held.job(job)).failure_reason).toMatch(
      /^the tool refused the mapping: the column "Name of the vessel" is not in the header/u,
    );
    expect(await mappingsOf(held, LIST)).toStrictEqual([]);
  });
});

test('a file that is not a csv fails with a sentence and asks no model', async () => {
  await inTransaction(async (held) => {
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
    await held.ask("UPDATE public.documents SET mime = 'application/vnd.ms-excel' WHERE id = $1", [
      LIST,
    ]);
    const router = noModel();

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'failed', job });
    expect((await held.job(job)).failure_reason).toBe(
      `the mapper reads a CSV, TSV, SDMX-CSV or JSON data table only, and document ${LIST} is ` +
        'application/vnd.ms-excel',
    );
    expect(router.chats()).toBe(0);
  });
});

// The list with the same fields, cut by tabs. A TSV has no quote, so the quoted field of the CSV
// is a plain field.
const LIST_TSV =
  readCsv(LIST_TEXT)
    .map((record) => record.fields.join('\t'))
    .join('\r\n') + '\r\n';

test.each([
  ['a TSV table', 'text/tab-separated-values', LIST_TSV],
  ['an SDMX-CSV table', 'application/vnd.sdmx.data+csv; version=1.0.0', LIST_TEXT],
])('%s is mapped and loads the same rows as the CSV', async (_name, mime, text) => {
  await inTransaction(async (held) => {
    const known = await recorded(held, 'vessel', 'Known Hull', { imo: KNOWN_IMO });
    await recorded(held, 'company', 'Owner Company', { imo_company_number: OWNER });
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.tsv', text, mime);

    expect(await held.step(makeMapper(CONFIG), mapperAnswers())).toStrictEqual({
      did: 'done',
      job,
    });
    const [mapping] = await mappingsOf(held, LIST);
    // The header has the same columns, so the mapping has the signature of the CSV.
    expect(mapping?.payload.header_sig).toBe(HEADER_SIG);
    const load = await promote(held, mapping?.id ?? '');
    await held.ask(OLDEST, [load]);

    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'done',
      job: load,
    });
    const loaded = await loadedOf(held, LIST);
    expect(loaded.map((row) => [row.op, row.label, row.target_id])).toStrictEqual([
      ['create_relation', null, null],
      ['create_entity', 'Nayara Star', null],
      ['update_attrs', null, known],
      ['create_relation', null, null],
    ]);
    // Each act cites the whole line of its row in the stored page.
    const lines = text.split('\r\n');
    expect(loaded.map((row) => row.passage)).toStrictEqual([
      lines[1],
      lines[1],
      lines[4],
      lines[4],
    ]);
    expect((await reportsOf(held, LIST))[0]?.title).toMatch(/4 rows read, 2 loaded, 2 excluded/u);
  });
});

test('the promotion of the mapping writes nothing to the graph and queues load_mapped', async () => {
  await inTransaction(async (held) => {
    const before = await held.ask(COUNTS);
    const job = await seedDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);
    await held.step(makeMapper(CONFIG), mapperAnswers());
    const [mapping] = await mappingsOf(held, LIST);
    const load = await promote(held, mapping?.id ?? '');

    expect(await held.job(load)).toStrictEqual({
      status: 'queued',
      kind: 'load_mapped',
      mapping: mapping?.id,
      failure_reason: null,
    });
    expect(await held.ask(COUNTS)).toStrictEqual(before);
    expect(load).not.toBe(job);
  });
});

test('the load proposes each row that fits, cited by the span of the row, and reports the rest', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    await held.ask(OLDEST, [mapped.load]);
    const [mapping] = await mappingsOf(held, LIST);

    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'done',
      job: mapped.load,
    });

    const loaded = await loadedOf(held, LIST);
    expect(loaded.map((row) => [row.op, row.label, row.target_id])).toStrictEqual([
      ['create_relation', null, null],
      ['create_entity', 'Nayara Star', null],
      ['update_attrs', null, mapped.known],
      ['create_relation', null, null],
    ]);
    // Each act of a row cites the row, names the document and carries the call of the mapping.
    expect(loaded.map((row) => [row.start, row.end])).toStrictEqual([
      [spanOf(0).start, spanOf(0).end],
      [spanOf(0).start, spanOf(0).end],
      [spanOf(3).start, spanOf(3).end],
      [spanOf(3).start, spanOf(3).end],
    ]);
    expect(loaded.map((row) => row.passage)).toStrictEqual([ROWS[0], ROWS[0], ROWS[3], ROWS[3]]);
    for (const row of loaded) {
      expect(row.src).toStrictEqual([LIST]);
      expect(row.model_call_id).toBe(mapping?.model_call_id);
    }
    // The new hull and its owner link are one batch, because the link names the hull.
    expect(loaded[0]?.batch_id).not.toBeNull();
    expect(loaded[0]?.batch_id).toBe(loaded[1]?.batch_id);
    expect(await callsOf(held, mapped.load)).toBe(0);

    const reports = await reportsOf(held, LIST);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.title).toMatch(/4 rows read, 2 loaded, 2 excluded/u);
    expect(held.stored).toHaveLength(1);
    const lines = new TextDecoder().decode(held.stored[0]?.bytes).trim().split('\r\n');
    expect(lines[0]).toBe(
      `# document ${LIST}; mapping ${mapped.mapping}; job ${mapped.load}; read 4; loaded 2; excluded 2; dropped 0`,
    );
    expect(lines[1]).toBe('row,page,start,end,reason');
    expect(lines.slice(2)).toStrictEqual([
      expect.stringMatching(new RegExp(`^2,1,${String(spanOf(1).start)},.*check digit`, 'u')),
      expect.stringMatching(new RegExp(`^3,1,${String(spanOf(2).start)},.*empty`, 'u')),
    ]);
    expect(held.stored[0]?.key).toBe(reports[0]?.s3_key);
  });
});

// The research AI starts the chain with the tool: the queue, the mapper, the promotion, the load.
test('enqueue_mapping starts the chain: mapper proposal, promotion and load of a small csv', async () => {
  await inTransaction(async (held) => {
    const known = await recorded(held, 'vessel', 'Known Hull', { imo: KNOWN_IMO });
    await recorded(held, 'company', 'Owner Company', { imo_company_number: OWNER });
    await storeDocument(held, LIST, 'https://www.lists.test/a.csv', LIST_TEXT);

    const tool = CATALOGUE.find((candidate) => candidate.name === 'enqueue_mapping');
    if (tool === undefined) throw new Error('the catalogue holds no enqueue_mapping');
    const queued = await held.asResearch(() =>
      callTool(
        tool,
        { query: async (text, values) => ({ rows: await held.ask(text, values) }) },
        { document: LIST },
      ),
    );
    const job = z.object({ jobId: z.uuid() }).parse(queued.ok ? queued.output : null).jobId;
    expect(await held.job(job)).toMatchObject({ kind: 'map_structured', status: 'queued' });
    await held.ask(OLDEST, [job]);

    expect(await held.step(makeMapper(CONFIG), mapperAnswers())).toStrictEqual({
      did: 'done',
      job,
    });
    const [mapping] = await mappingsOf(held, LIST);
    const load = await promote(held, mapping?.id ?? '');
    expect(await held.job(load)).toMatchObject({ kind: 'load_mapped', status: 'queued' });
    await held.ask(OLDEST, [load]);

    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'done',
      job: load,
    });
    const loaded = await loadedOf(held, LIST);
    expect(loaded.map((row) => [row.op, row.label, row.target_id])).toStrictEqual([
      ['create_relation', null, null],
      ['create_entity', 'Nayara Star', null],
      ['update_attrs', null, known],
      ['create_relation', null, null],
    ]);
    expect((await reportsOf(held, LIST))[0]?.title).toMatch(/4 rows read, 2 loaded, 2 excluded/u);
  });
});

test('a load that runs two times writes each act and the report once', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    await held.ask(OLDEST, [mapped.load]);
    const loader = makeLoader({ store: storeOf(held) });
    const twice: RunnerAgent = {
      ...loader,
      run: async (context) => {
        await loader.run(context);
        return loader.run(context);
      },
    };

    expect(await held.step(twice, noModel())).toStrictEqual({ did: 'done', job: mapped.load });

    expect(await loadedOf(held, LIST)).toHaveLength(4);
    expect(await reportsOf(held, LIST)).toHaveLength(1);
  });
});

const pendingUnits = z.array(z.object({ unit_id: z.uuid() }));

/** The operator promotes each unit that the first load proposed. A unit whose end waits in
 * another unit is promoted after that unit, so each round promotes what it can. */
const promoteAllOfTheLoad = async (held: Held): Promise<void> => {
  // Only the acts of this test: another test file can hold a lock on an act of the fixture, and the
  // two then wait for each other (40P01). The units are read first, because the update removes the mark.
  let left = pendingUnits
    .parse(
      await held.ask(
        `SELECT DISTINCT unit_id FROM public.proposals
          WHERE author_role = 'gabriel_agent' AND op <> 'map_document' AND status = 'pending'
            AND xact = pg_current_xact_id()
          ORDER BY unit_id`,
      ),
    )
    .map((row) => row.unit_id);
  await held.ask('ALTER TABLE public.proposals DISABLE TRIGGER proposals_append_only');
  await held.ask("UPDATE public.proposals SET xact = '1'::xid8 WHERE xact = pg_current_xact_id()");
  await held.ask('ALTER TABLE public.proposals ENABLE ALWAYS TRIGGER proposals_append_only');
  while (left.length > 0) {
    const waits: string[] = [];
    for (const unit of left) {
      await held.ask('SAVEPOINT a_unit');
      try {
        await held.asApp(() => held.ask("SELECT public.promote_unit($1::uuid, 'a test')", [unit]));
        await held.ask('RELEASE SAVEPOINT a_unit');
      } catch {
        await held.ask('ROLLBACK TO SAVEPOINT a_unit');
        waits.push(unit);
      }
    }
    if (waits.length === left.length) throw new Error('no unit of the load can be promoted');
    left = waits;
  }
};

test('a load after the promotion of the first one proposes no act that changes nothing', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    await held.ask(OLDEST, [mapped.load]);
    const loader = makeLoader({ store: storeOf(held) });
    await held.step(loader, noModel());
    const first = await loadedOf(held, LIST);
    await promoteAllOfTheLoad(held);
    const graph = await held.ask(COUNTS);

    const again = await held.idOf(
      `INSERT INTO public.jobs (document_id, kind, mapping) VALUES ($1, 'load_mapped', $2::uuid)
       RETURNING id::text AS id`,
      [LIST, mapped.mapping],
    );
    await held.ask(OLDEST, [again]);
    expect(await held.step(loader, noModel())).toStrictEqual({ did: 'done', job: again });

    expect(await loadedOf(held, LIST)).toHaveLength(first.length);
    expect(await held.ask(COUNTS)).toStrictEqual(graph);
    expect(await reportsOf(held, LIST)).toHaveLength(2);
    expect(held.stored[1]?.bytes).toBeDefined();
    const lines = new TextDecoder().decode(held.stored[1]?.bytes).split('\r\n');
    expect(lines[0]).toMatch(/read 4; loaded 2; excluded 2; dropped 0$/u);
  });
});

test('two loads give two reports, each with its own title and counts', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    await seedDocument(held, SECOND, 'https://lists.test/b.csv', SECOND_TEXT);
    await held.step(makeMapper(CONFIG), noModel());
    const loads = z
      .array(z.object({ id: z.uuid() }))
      .parse(await held.ask("SELECT id FROM public.jobs WHERE kind = 'load_mapped'"));
    expect(loads).toHaveLength(2);
    for (const load of loads) await held.ask(OLDEST, [load.id]);
    const loader = makeLoader({ store: storeOf(held) });

    await held.step(loader, noModel());
    await held.step(loader, noModel());

    const first = await reportsOf(held, LIST);
    const other = await reportsOf(held, SECOND);
    expect(first).toHaveLength(1);
    expect(other).toHaveLength(1);
    expect(first[0]?.id).not.toBe(other[0]?.id);
    expect(first[0]?.title).toMatch(/4 rows read, 2 loaded, 2 excluded/u);
    expect(other[0]?.title).toMatch(/1 rows read, 1 loaded, 0 excluded/u);
    expect(mapped.load).toBeTruthy();
  });
});

test('a second file of the same host and header reuses the mapping and asks no model', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    const job = await seedDocument(held, SECOND, 'https://lists.test/b.csv', SECOND_TEXT);
    const router = noModel();

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'done', job });

    expect(router.chats()).toBe(0);
    expect(await callsOf(held, job)).toBe(0);
    expect(await mappingsOf(held, SECOND)).toStrictEqual([]);
    const queued = await held.ask(
      "SELECT mapping, status FROM public.jobs WHERE document_id = $1 AND kind = 'load_mapped'",
      [SECOND],
    );
    expect(queued).toStrictEqual([{ mapping: mapped.mapping, status: 'queued' }]);
  });
});

test('two rows with one new identifier create one entity, and the second row reuses it', async () => {
  await inTransaction(async (held) => {
    await mappedList(held);
    const twice = [
      HEADER,
      `Twin Hull,${SPARE_IMO},Malta,,`,
      `Twin Hull,${SPARE_IMO},Malta,,x`,
    ].join('\n');
    const job = await seedDocument(held, SECOND, 'https://lists.test/b.csv', twice);
    expect(await held.step(makeMapper(CONFIG), noModel())).toStrictEqual({ did: 'done', job });
    const load = await held.idOf(
      "SELECT id FROM public.jobs WHERE document_id = $1 AND kind = 'load_mapped'",
      [SECOND],
    );
    await held.ask(OLDEST, [load]);

    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'done',
      job: load,
    });

    const created = (await loadedOf(held, SECOND)).filter((row) => row.op === 'create_entity');
    expect(created.map((row) => row.label)).toStrictEqual(['Twin Hull']);
  });
});

test('a second file of another host gets a new mapping act', async () => {
  await inTransaction(async (held) => {
    await mappedList(held);
    const job = await seedDocument(held, SECOND, 'https://other.test/b.csv', SECOND_TEXT);
    const router = mapperAnswers();

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'done', job });
    expect(router.chats()).toBe(1);
    expect(await mappingsOf(held, SECOND)).toHaveLength(1);
  });
});

test('a load of a file whose header differs fails with a sentence and writes nothing', async () => {
  await inTransaction(async (held) => {
    const mapped = await mappedList(held);
    const mapJob = await seedDocument(
      held,
      SECOND,
      'https://lists.test/b.csv',
      'Name,IMO\nOther Hull,9100023\n',
    );
    await held.ask('UPDATE public.jobs SET created_at = now() WHERE id = $1', [mapJob]);
    const load = await held.idOf(
      `INSERT INTO public.jobs (document_id, kind, mapping) VALUES ($1, 'load_mapped', $2::uuid)
       RETURNING id::text AS id`,
      [SECOND, mapped.mapping],
    );
    await held.ask(OLDEST, [load]);

    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'failed',
      job: load,
    });
    expect((await held.job(load)).failure_reason).toMatch(/is not the header of mapping/u);
    expect(await loadedOf(held, SECOND)).toStrictEqual([]);
  });
});

// The port file of the CREA tracker: a recipe maps it with no model, and the load gives one figure
// for each port and day. "Nakhodka" of the products file is the Port of Nakhodka, a name that no
// port of the record has is refused, and a cargo of another country is a figure of its own.
const CREA_HEADER = [
  'origin_name,origin_port_name,origin_zone_name,origin_iso2,origin_country,origin_region,',
  'origin_area,commodity_origin_iso2,commodity_origin_country,commodity_origin_region,',
  'pricing_scenario,value_tonne,value_m3,value_gas_m3,trade_count,avg_vessel_age,',
  'avg_n_inspections_2y,avg_deficiencies_per_inspection_2y,avg_detentions_per_inspection_2y,',
  'avg_n_detentions_2y,value_eur,value_usd,departure_date',
].join('');
const CREA_ROW = (port: string, origin: string, tonne: string, day: string): string =>
  `${port},${port},${port},RU,Russia,Others,Baltic,${origin},x,Others,default,${tonne},1,1,1,5,,,,,1,1,${day}`;
const CREA_TEXT =
  [
    CREA_HEADER,
    CREA_ROW('Primorsk', 'RU', '100.5', '2021-01-02'),
    CREA_ROW('Nakhodka', 'RU', '7', '2021-01-02'),
    CREA_ROW('Nowhere', 'RU', '1', '2021-01-02'),
    CREA_ROW('Primorsk', 'KZ', '3', '2021-01-02'),
    CREA_ROW('Primorsk', 'RU', '4', '2021-02-30'),
  ].join('\r\n') + '\r\n';
const CREA_URI =
  'https://api.russiafossiltracker.com/v0/chart/departure_by_port?format=csv&commodity=oil_products' +
  '&departure_date_from=2021-01-01&departure_date_to=2025-12-31';

const callRows = z.array(
  z.object({ agent: z.string(), endpoint: z.string(), input_tokens: z.number() }),
);
const figureRows = z.array(
  z.object({
    period: z.string(),
    value: z.string(),
    reporter: z.string(),
    port: z.string(),
  }),
);

test('a recipe maps the tracker port file with no model, and the load gives a figure for each port and day', async () => {
  await inTransaction(async (held) => {
    const primorsk = await recorded(held, 'port', 'Port of Primorsk', { unlocode: 'RUPRI' });
    const nakhodka = await recorded(held, 'port', 'Port of Nakhodka', { unlocode: 'RUNJK' });
    const job = await seedDocument(held, LIST, CREA_URI, CREA_TEXT);
    const router = noModel();

    expect(await held.step(makeMapper(CONFIG), router)).toStrictEqual({ did: 'done', job });
    expect(router.chats()).toBe(0);
    const [mapping] = await mappingsOf(held, LIST);
    expect(mapping?.payload.table).toBe('crea_departures_by_port_oil_products');
    const calls = callRows.parse(
      await held.ask(`SELECT agent, endpoint, input_tokens FROM public.model_call WHERE id = $1`, [
        mapping?.model_call_id,
      ]),
    );
    expect(calls).toStrictEqual([
      { agent: 'deterministic_mapper', endpoint: 'none', input_tokens: 0 },
    ]);

    const load = await promote(held, mapping?.id ?? '');
    await held.ask(OLDEST, [load]);
    expect(await held.step(makeLoader({ store: storeOf(held) }), noModel())).toStrictEqual({
      did: 'done',
      job: load,
    });
    const figures = figureRows.parse(
      await held.ask(
        `SELECT period, value::text AS value, reporter, subject_id::text AS port
           FROM public.observation WHERE document_id = $1 ORDER BY value::numeric`,
        [LIST],
      ),
    );
    expect(figures).toStrictEqual([
      { period: '2021-01-02', value: '3', reporter: 'KZ', port: primorsk },
      { period: '2021-01-02', value: '7', reporter: 'RU', port: nakhodka },
      { period: '2021-01-02', value: '100.5', reporter: 'RU', port: primorsk },
    ]);
    expect((await reportsOf(held, LIST))[0]?.title).toMatch(/5 rows read, 3 loaded, 2 excluded/u);
  });
});

// Two files of the tracker share a host and a header and differ in the measure. The second file
// takes the mapping of its own recipe, and never the accepted mapping of the first one.
const CREA_CRUDE_URI = CREA_URI.replace('oil_products', 'crude_oil');

test('a recipe file never takes the accepted mapping of another file of the same host and header', async () => {
  await inTransaction(async (held) => {
    await recorded(held, 'port', 'Port of Primorsk', { unlocode: 'RUPRI' });
    const first = await seedDocument(held, LIST, CREA_URI, CREA_TEXT);
    expect(await held.step(makeMapper(CONFIG), noModel())).toStrictEqual({
      did: 'done',
      job: first,
    });
    const [products] = await mappingsOf(held, LIST);
    await promote(held, products?.id ?? '');

    const second = await seedDocument(
      held,
      SECOND,
      CREA_CRUDE_URI,
      CREA_TEXT + CREA_ROW('Primorsk', 'RU', '9', '2021-01-03') + '\r\n',
    );
    expect(await held.step(makeMapper(CONFIG), noModel())).toStrictEqual({
      did: 'done',
      job: second,
    });
    const [crude] = await mappingsOf(held, SECOND);
    expect(crude?.payload.table).toBe('crea_departures_by_port_crude_oil');
    expect(crude?.id).not.toBe(products?.id);
  });
});

test('a file of a recipe host that no recipe knows never takes the recipe mapping of another file', async () => {
  await inTransaction(async (held) => {
    await recorded(held, 'port', 'Port of Primorsk', { unlocode: 'RUPRI' });
    await seedDocument(held, LIST, CREA_URI, CREA_TEXT);
    await held.step(makeMapper(CONFIG), noModel());
    const [products] = await mappingsOf(held, LIST);
    await promote(held, products?.id ?? '');

    // No recipe knows the commodity lng, and the header is the same.
    await seedDocument(
      held,
      SECOND,
      CREA_URI.replace('oil_products', 'lng'),
      CREA_TEXT + CREA_ROW('Primorsk', 'RU', '9', '2021-01-03') + '\r\n',
    );
    await held.step(makeMapper(CONFIG), noModel());
    const queued = await held.ask(
      "SELECT mapping FROM public.jobs WHERE document_id = $1 AND kind = 'load_mapped'",
      [SECOND],
    );
    expect(queued).toStrictEqual([]);
  });
});

test('the subject of a figure is found among the entities of the type that the mapping names', async () => {
  await inTransaction(async (held) => {
    const port = await recorded(held, 'port', 'Port of Primorsk', { unlocode: 'RUPRI' });
    // A terminal of the same code is no port, and it must not make the lookup ambiguous.
    await recorded(held, 'facility', 'Primorsk export terminal', { unlocode: 'RUPRI' });
    await seedDocument(held, LIST, CREA_URI, CREA_TEXT);
    await held.step(makeMapper(CONFIG), noModel());
    const [mapping] = await mappingsOf(held, LIST);
    const load = await promote(held, mapping?.id ?? '');
    await held.ask(OLDEST, [load]);
    await held.step(makeLoader({ store: storeOf(held) }), noModel());
    const figures = figureRows.parse(
      await held.ask(
        `SELECT period, value::text AS value, reporter, subject_id::text AS port
           FROM public.observation WHERE document_id = $1 AND reporter = 'RU'
            AND value = 100.5`,
        [LIST],
      ),
    );
    expect(figures.map((one) => one.port)).toStrictEqual([port]);
  });
});
