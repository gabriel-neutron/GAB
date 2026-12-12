import { expect, test } from 'vitest';

import { completeness, type Entity, type SearchRecord } from './map-completeness-rules.ts';

const entity = (id: string, type: string, more: Partial<Entity> = {}): Entity => ({
  id,
  type,
  label: id,
  geometry: null,
  assetKind: null,
  positionPrecision: null,
  operatorText: null,
  attributeKeys: [],
  ...more,
});
const relation = (src: string, type: string, dst: string, validTo: string | null = null) => ({
  src,
  type,
  dst,
  validTo,
});
const field = (id: string) => entity(id, 'facility', { geometry: 'Point', assetKind: 'field' });
const segment = (id: string) =>
  entity(id, 'facility', { geometry: 'Point', assetKind: 'pipeline_segment' });
const on = (item: SearchRecord['item'], entityId: string): SearchRecord => ({
  item,
  entityId,
  day: '2026-11-30',
  documents: ['doc'],
});

// The main network: three parties that own each other. `lone` operates a field and has no parent.
const entities = [
  entity('state', 'state_body'),
  entity('holding', 'company', { attributeKeys: ['inn', 'v1_id', 'position_precision'] }),
  entity('daughter', 'company'),
  entity('lone', 'company'),
  entity('act', 'legal_act'),
  entity('unit', 'military_unit', { geometry: 'Point' }),
  entity('refinery', 'facility', { geometry: 'Point', assetKind: 'refinery' }),
  field('linked'),
  field('alone'),
  field('ended'),
  segment('pipe'),
];
const relations = [
  relation('state', 'owns', 'holding'),
  relation('daughter', 'subordinate_to', 'holding'),
  relation('daughter', 'operates', 'linked'),
  relation('linked', 'crude_flows_to', 'refinery'),
  relation('daughter', 'operates', 'refinery'),
  relation('lone', 'operates', 'alone'),
  relation('lone', 'designated_by', 'act'),
  relation('holding', 'designated_by', 'act'),
  relation('daughter', 'operates', 'ended', '2020-01-01'),
  relation('daughter', 'operates', 'pipe'),
];
const run = (records: readonly SearchRecord[] = [], aliases = new Map<string, string>()) =>
  completeness({ entities, relations, records, aliases, today: '2026-11-30' });
const point = (report: ReturnType<typeof run>, id: string) =>
  report.points.find((p) => p.entity.id === id);

test('the three items of a point', () => {
  const report = run();
  expect(report.points.map((p) => p.entity.id)).toStrictEqual([
    'refinery',
    'linked',
    'alone',
    'ended',
    'pipe',
  ]);
  expect(point(report, 'linked')).toMatchObject({
    operator: 'held',
    parent: 'held',
    downstream: 'held',
    complete: true,
    parents: ['holding', 'state'],
    fields: { point: 0, companies: 0, parents: 1 },
  });
  // A shared sanction is no parent chain, and a relation that ended gives no operator.
  expect(point(report, 'alone')).toMatchObject({
    inMain: true,
    operator: 'held',
    parent: 'open',
    downstream: 'na',
  });
  // Only a pipeline segment needs its downstream link.
  expect(point(report, 'pipe')).toMatchObject({ downstream: 'open', complete: false });
  expect(point(report, 'ended')).toMatchObject({ operator: 'open', parent: 'waits' });
});

test('a company on the map counts each owner one time', () => {
  const report = completeness({
    entities: [
      entity('works', 'company', { geometry: 'Point' }),
      entity('owner', 'company', { attributeKeys: ['inn', 'lei'] }),
    ],
    relations: [relation('owner', 'owns', 'works')],
    records: [],
    aliases: new Map(),
    today: '2026-11-30',
  });
  expect(report.points[0]?.fields).toStrictEqual({ point: 0, companies: 2, parents: 0 });
});

test('a "nothing found" record closes the work, also under a merged id', () => {
  const report = run(
    [
      on('parent', 'absorbed'),
      on('downstream', 'alone'),
      on('operator', 'ended'),
      on('downstream', 'ended'),
      on('downstream', 'pipe'),
    ],
    new Map([['absorbed', 'lone']]),
  );
  expect(point(report, 'alone')).toMatchObject({
    parent: 'nothing_found',
    downstream: 'nothing_found',
    complete: true,
  });
  expect(point(report, 'ended')).toMatchObject({ operator: 'nothing_found', parent: 'na' });
  expect(report.work).toStrictEqual([]);
});
