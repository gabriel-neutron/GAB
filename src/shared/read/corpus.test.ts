// The memory of the corpus, with a stubbed fetch. One read of the five views serves every
// caller, a failure clears the memory, and a refresh reads again. The words of the relation types
// travel with the corpus and are read once, because a refresh of the record does not change them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { claimShards } from '@gab/release/claim-shards';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Corpus } from './model';

// A row of each view, copied whole. Nothing here reaches a database or a network.
const DOCUMENT_ROW = {
  id: 'doc_8f2a41',
  kind: 'report',
  title: 'Port of Rotterdam — bulk cargo throughput, Q2 2026',
  uri: null,
  archive_uri: null,
  sha256: null,
  mime: null,
  retrieved_at: null,
  created_at: '2026-08-25T03:25:13.270163+00:00',
  cost_eur: null,
  doc_type: 'report',
};

const NORTHERN = {
  id: '94172363-dab1-4fc3-ae2a-16e3430879be',
  type: 'vessel',
  proposed_type: null,
  label: 'MV Northern Ledger',
  geom: { type: 'Point', coordinates: [4.4777, 51.9244] },
  attrs: { imo: { v: '9482137', src: ['doc_8f2a41'] } },
  sources: ['doc_8f2a41'],
  promoted_from: '5f8d5190-1df6-46b4-b6aa-8066b505c01d',
  created_at: '2026-08-25T03:25:13.270163+00:00',
  updated_at: '2026-08-25T03:25:13.270163+00:00',
};

const SOUTHERN = {
  ...NORTHERN,
  id: '0ea482d0-cd00-4c77-911e-419dd2d1779f',
  label: 'MV Southern Ledger',
};

// A row of `full_map` for one entity. It stands at its own point, so it borrows from nobody and
// it names no parent. The word is absent: the fixture states nothing about this position.
const placedAt = (entity: { id: string; geom: unknown }): unknown => ({
  id: entity.id,
  type: 'vessel',
  label: 'MV Northern Ledger',
  geom: entity.geom,
  position_precision: null,
  parent_id: null,
});

const RELATION_ROW = {
  id: 'e0a8a817-0dac-49db-8627-a342609a3092',
  type: 'operates',
  proposed_type: null,
  src_kind: 'entity',
  src_id: '0ea482d0-cd00-4c77-911e-419dd2d1779f',
  dst_kind: 'entity',
  dst_id: '94172363-dab1-4fc3-ae2a-16e3430879be',
  valid_from: null,
  valid_to: null,
  attrs: {},
  sources: ['doc_8f2a41'],
  promoted_from: '5f8d5190-1df6-46b4-b6aa-8066b505c01d',
  created_at: '2026-08-25T03:25:13.270163+00:00',
  updated_at: '2026-08-25T03:25:13.270163+00:00',
};

const RELATION_TYPE_ROW = {
  key: 'operates',
  label: 'operates',
  inverse_label: 'is operated by',
  takes_interval: true,
  retired: false,
};

const PROPOSAL_ROW = {
  id: '07e80431-1df2-4b32-ab9c-16f3cab6d2c7',
  op: 'update_attrs',
  target_kind: 'entity',
  target_id: '94172363-dab1-4fc3-ae2a-16e3430879be',
  payload: { attrs: { flag: { v: 'PA', src: ['doc_8f2a41'] } } },
  src: ['doc_8f2a41'],
  names: [],
  prior_value: null,
  dissent: false,
  author_role: 'gabriel_agent',
  proposer: 'extractor',
  model_call_id: null,
  status: 'pending',
  created_at: '2026-08-25T03:25:13.734752+00:00',
  decided_at: null,
  decided_by: null,
  decided_as: null,
  decision_origin: null,
  origin_label: null,
  batch_id: null,
};

let entityRows: readonly (typeof NORTHERN)[] = [NORTHERN];
let refuseEntity = false;

const listed = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const rowsOf = (view: string): readonly unknown[] => {
  if (view === 'document') return [DOCUMENT_ROW];
  if (view === 'entity') return entityRows;
  if (view === 'relation') return [RELATION_ROW];
  if (view === 'relation_type') return [RELATION_TYPE_ROW];
  if (view === 'document_provider') return [{ id: 'p1', name: 'Provider one', licence: 'CC-BY' }];
  // The view answers for every entity, so its rows follow the entity rows of the moment.
  if (view === 'full_map') return entityRows.map((row) => placedAt(row));
  return [PROPOSAL_ROW];
};

let serviceDown = false;

const RELEASE_FOLDER = join(import.meta.dirname, '../../../packages/site/fixtures/release');

const csv = (name: string): string => readFileSync(join(RELEASE_FOLDER, name), 'utf8');
const shards = claimShards(csv('claims.csv'), csv('relations.csv'), csv('entities.csv'));

// The host of the application serves the release folder beside it, with the shards that the build
// wrote, and the page file otherwise.
const releaseFile = (address: URL): Response => {
  const shard = shards.get(address.pathname.slice('/release/'.length));
  if (shard !== undefined) return new Response(shard);
  try {
    return new Response(
      readFileSync(join(RELEASE_FOLDER, address.pathname.slice('/release/'.length))),
    );
  } catch {
    return new Response('not found', { status: 404 });
  }
};

const stub = vi.fn((input: URL): Promise<Response> => {
  if (input.pathname.startsWith('/release/')) return Promise.resolve(releaseFile(input));
  const view = input.pathname.slice(1);
  if (serviceDown) return Promise.resolve(listed({ message: 'down' }, 503));
  if (view === 'entity' && refuseEntity) return Promise.resolve(listed({ message: 'no' }, 400));
  return Promise.resolve(listed(rowsOf(view)));
});

const viewsRead = (): readonly string[] =>
  stub.mock.calls.map(([input]) => input.pathname.slice(1)).sort();

const READ_ONCE = ['document', 'entity', 'full_map', 'proposal', 'relation'];

const VOCABULARY = 'relation_type';

// The whole sentence of a refusal, so a test cannot pass on a failure of another kind.
const refusalOf = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (cause) {
    return cause instanceof Error ? cause.message : 'a refusal that carries no sentence';
  }
  throw new Error('the corpus arrived from a read that must fail');
};

beforeEach(() => {
  entityRows = [NORTHERN];
  refuseEntity = false;
  serviceDown = false;
  stub.mockClear();
  vi.stubGlobal('fetch', stub);
  vi.stubGlobal('document', { baseURI: 'http://site.test/' });
  // The module holds the answer of the read, so each test takes its own copy of the module.
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('two callers of the corpus make one read of each view, and share the answer', async () => {
  const { loadCorpus } = await import('./corpus');

  const first = await loadCorpus();
  const second = await loadCorpus();

  expect(viewsRead()).toStrictEqual([...READ_ONCE, VOCABULARY].sort());
  expect(second).toBe(first);
});

test('two callers that ask together make one read of each view', async () => {
  const { loadCorpus } = await import('./corpus');

  const [first, second] = await Promise.all([loadCorpus(), loadCorpus()]);

  expect(viewsRead()).toStrictEqual([...READ_ONCE, VOCABULARY].sort());
  expect(second).toBe(first);
});

test('a read that fails clears the memory, so the next caller reads again and arrives', async () => {
  refuseEntity = true;
  const { loadCorpus } = await import('./corpus');

  expect(await refusalOf(() => loadCorpus())).toBe(
    'The read API refused the entity list, and answered 400.',
  );

  refuseEntity = false;
  const read = await loadCorpus();

  expect(read.entities.map((entity) => entity.label)).toStrictEqual(['MV Northern Ledger']);
  expect(viewsRead()).toStrictEqual([...READ_ONCE, ...READ_ONCE, VOCABULARY].sort());
});

test('a refresh reads the five views again, and gives the later record', async () => {
  const { loadCorpus, refreshCorpus } = await import('./corpus');

  const before = await loadCorpus();
  entityRows = [NORTHERN, SOUTHERN];
  const seen: Corpus[] = [];
  await refreshCorpus(async () => {
    seen.push(await loadCorpus());
  });
  const after = seen[0];

  expect(viewsRead()).toStrictEqual([...READ_ONCE, ...READ_ONCE, VOCABULARY].sort());
  expect(before.entities.map((entity) => entity.label)).toStrictEqual(['MV Northern Ledger']);
  expect(after?.entities.map((entity) => entity.label)).toStrictEqual([
    'MV Northern Ledger',
    'MV Southern Ledger',
  ]);
});

test('a forgotten corpus is read again by the next caller, with the later record', async () => {
  const { loadCorpus, forgetCorpus } = await import('./corpus');

  await loadCorpus();
  entityRows = [NORTHERN, SOUTHERN];
  forgetCorpus();
  const after = await loadCorpus();

  expect(viewsRead()).toStrictEqual([...READ_ONCE, ...READ_ONCE, VOCABULARY].sort());
  expect(after.entities.map((entity) => entity.label)).toStrictEqual([
    'MV Northern Ledger',
    'MV Southern Ledger',
  ]);
});

test('a refresh holds its later answer, and a caller after it reads no view again', async () => {
  const { loadCorpus, refreshCorpus } = await import('./corpus');

  await loadCorpus();
  await refreshCorpus(async () => {
    await loadCorpus();
  });
  await loadCorpus();

  expect(viewsRead()).toStrictEqual([...READ_ONCE, ...READ_ONCE, VOCABULARY].sort());
});

test('a service that does not answer gives the corpus from the files of the release', async () => {
  serviceDown = true;
  const { loadCorpus } = await import('./corpus');

  const read = await loadCorpus();

  expect(read.entities.length).toBeGreaterThan(0);
  expect(read.proposals).toStrictEqual([]);
  expect(read.relationTypes.map((one) => one.key)).toContain('owns');
});

test('a service that comes back is read again after a refresh', async () => {
  serviceDown = true;
  const { loadCorpus, refreshCorpus } = await import('./corpus');
  await loadCorpus();

  serviceDown = false;
  const seen: Corpus[] = [];
  await refreshCorpus(async () => {
    seen.push(await loadCorpus());
  });

  expect(seen[0]?.entities.map((entity) => entity.label)).toStrictEqual(['MV Northern Ledger']);
});

test('a service that comes back gives its providers after a refresh', async () => {
  serviceDown = true;
  const { loadCorpus, refreshCorpus } = await import('./corpus');
  const { loadProviders } = await import('./providers');
  await loadCorpus();
  expect(await loadProviders()).toStrictEqual([]);

  serviceDown = false;
  await refreshCorpus(async () => {
    await loadCorpus();
  });

  expect((await loadProviders()).map((one) => one.name)).toStrictEqual(['Provider one']);
});

test('with the service down, the history of decided acts is empty and does not fail', async () => {
  serviceDown = true;
  const { loadDecidedActs } = await import('./decided-acts');
  expect(await loadDecidedActs('any-act')).toStrictEqual([]);
});

test('the time of the read is set by a read, kept by a held answer and changed by a refresh', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2026-11-08T10:00:00Z'));
    const { loadCorpus, refreshCorpus } = await import('./corpus');
    const { readTimeNow, readTimeText } = await import('./read-time');
    const said = () => {
      const time = readTimeNow();
      return time === null ? null : readTimeText(time);
    };
    expect(said()).toBeNull();

    await loadCorpus();
    expect(said()).toBe('2026-11-08 10:00 UTC');

    vi.setSystemTime(new Date('2026-11-08T10:05:00Z'));
    await loadCorpus();
    expect(said()).toBe('2026-11-08 10:00 UTC');

    await refreshCorpus(async () => {
      await loadCorpus();
    });
    expect(said()).toBe('2026-11-08 10:05 UTC');
  } finally {
    vi.useRealTimers();
  }
});

test('the graph reads the columns it draws from the service, and no document or map', async () => {
  const { loadGraphCorpus } = await import('./corpus');

  const graph = await loadGraphCorpus();

  const asked = stub.mock.calls.map(([input]) => `${input.pathname.slice(1)}${input.search}`);
  expect(asked.sort()).toStrictEqual(
    [
      'entity?select=id%2Ctype%2Clabel',
      'proposal?status=eq.pending',
      'relation?select=id%2Ctype%2Csrc_kind%2Csrc_id%2Cdst_kind%2Cdst_id',
      VOCABULARY,
    ].sort(),
  );
  expect(graph.entities.map((one) => one.label)).toStrictEqual([NORTHERN.label]);
  expect(graph.relations.map((one) => one.id)).toStrictEqual([RELATION_ROW.id]);
  expect(graph.proposals.map((one) => one.id)).toStrictEqual([PROPOSAL_ROW.id]);
});

test('the graph of a release fetches no claims file', async () => {
  serviceDown = true;
  const { loadGraphCorpus } = await import('./corpus');

  const graph = await loadGraphCorpus();

  expect(graph.entities.length).toBeGreaterThan(0);
  expect(viewsRead().filter((view) => view.startsWith('release/'))).toStrictEqual([
    'release/entities.csv',
    'release/manifest.json',
    'release/relations.csv',
  ]);
});

test('the map of a release fetches the rows that it draws, and not the claims file', async () => {
  serviceDown = true;
  const { loadMapCorpus } = await import('./corpus');

  const map = await loadMapCorpus();

  expect(map.positions.some((one) => one.point !== null)).toBe(true);
  const fetched = viewsRead().filter((view) => view.startsWith('release/'));
  expect(fetched).toContain('release/claim-shards/map.csv');
  expect(fetched).not.toContain('release/claims.csv');
});

test('the page of one entity of a release fetches its shard, and not the claims file', async () => {
  serviceDown = true;
  const { loadPageCorpus } = await import('./corpus');

  const page = await loadPageCorpus('0a1f0000-0000-4000-8000-000000000001');

  expect(page.entities.length).toBeGreaterThan(0);
  const fetched = viewsRead().filter((view) => view.startsWith('release/'));
  expect(fetched.filter((view) => view.startsWith('release/claim-shards/'))).toHaveLength(1);
  expect(fetched).not.toContain('release/claims.csv');
});

test('the map and the page of an entity share one read of the service', async () => {
  const { loadMapCorpus, loadPageCorpus } = await import('./corpus');

  await loadMapCorpus();
  await loadPageCorpus(NORTHERN.id);

  expect(viewsRead()).toStrictEqual([...READ_ONCE, VOCABULARY].sort());
});
