// The completeness report of the civil map points (#1534, ADR 0040). Read only: it reads the api
// schema as the operator role, in one transaction that refuses a write. It does not read the map
// view.
//
// pnpm map:completeness [--out <folder>]
//
// The summary goes to the console. The folder gets points.csv (each point), work.csv (each open
// search; a "nothing found" record closes it), records.csv (each "nothing found" record), nodes.csv (the information fields of each point,
// company and parent, the emptiest first) and groups.csv (each isolated civil group).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { completeness, type Entity, type Item, type State } from './map-completeness-rules.ts';

/** One read of the database, as this report needs it. */
export interface Reader {
  query(text: string): Promise<{ readonly rows: readonly unknown[] }>;
}

const rows = async <T>(reader: Reader, text: string): Promise<readonly T[]> =>
  (await reader.query(text)).rows as readonly T[];

export const readReport = async (reader: Reader, today: string) => {
  const entities = await rows<Entity>(
    reader,
    `SELECT id, type, label, geom->>'type' AS geometry,
       attrs #>> '{asset_kind,v}' AS "assetKind",
       attrs #>> '{position_precision,v}' AS "positionPrecision",
       nullif(concat_ws(' | ', attrs #>> '{operator,v}', attrs #>> '{owner,v}',
         attrs #>> '{shareholders,v}'), '') AS "operatorText",
       ARRAY(SELECT jsonb_object_keys(attrs)) AS "attributeKeys"
     FROM api.entity`,
  );
  const relations = await rows<{ type: string; src: string; dst: string; validTo: string | null }>(
    reader,
    `SELECT type, src_id AS src, dst_id AS dst, valid_to::text AS "validTo"
     FROM api.relation WHERE src_kind = 'entity' AND dst_kind = 'entity'`,
  );
  const aliases = await rows<{ absorbed: string; survivor: string }>(
    reader,
    'SELECT absorbed_id AS absorbed, survivor_id AS survivor FROM api.entity_alias',
  );
  // The record can be older than this report: with no view, no search is recorded yet.
  const [view] = await rows<{ held: boolean }>(
    reader,
    `SELECT to_regclass('api.search_record') IS NOT NULL AS held`,
  );
  const records = view?.held
    ? await rows<{ entityId: string; item: Item; day: string }>(
        reader,
        `SELECT entity_id AS "entityId", item, created_at::date::text AS day, documents
         FROM api.search_record ORDER BY created_at, id`,
      )
    : [];
  return {
    recordsHeld: view?.held === true,
    records,
    ...completeness({
      entities,
      relations,
      records,
      aliases: new Map(aliases.map((one) => [one.absorbed, one.survivor])),
      today,
    }),
  };
};

type Report = Awaited<ReturnType<typeof readReport>>;

const count = <T>(values: readonly T[], keyOf: (value: T) => string): Record<string, number> => {
  const held: Record<string, number> = {};
  for (const value of values) held[keyOf(value)] = (held[keyOf(value)] ?? 0) + 1;
  return held;
};

export const summaryOf = (report: Report) => {
  const { points } = report;
  const outside = points.filter((p) => !p.inMain);
  const linked = new Set(report.isolated.filter((g) => g.length > 1).flat());
  const states = (item: 'operator' | 'parent' | 'downstream'): Record<State, number> =>
    count(points, (p) => p[item]);
  const fields = (of: (p: Report['points'][number]) => number): number =>
    points.reduce((total, p) => total + of(p), 0);
  return {
    searchRecords: report.recordsHeld ? 'read' : 'absent: the database holds no search record yet',
    mainNetwork: report.mainSize,
    partyNetworkOfItem2: report.partyNetworkSize,
    civilPoints: points.length,
    byGeometry: count(points, (p) => p.entity.geometry ?? ''),
    complete: points.filter((p) => p.complete).length,
    outsideMain: outside.length,
    outsideMainWithNoLink: outside.filter((p) => !linked.has(p.entity.id)).length,
    operatorOrOwner: states('operator'),
    operatorOpenWithText: points.filter(
      (p) => p.operator === 'open' && p.entity.operatorText !== null,
    ).length,
    parentChain: states('parent'),
    downstreamLink: states('downstream'),
    openSearches: count(report.work, (w) => w.item),
    // A company or a parent that serves several points counts once for each point.
    informationFields: {
      points: fields((p) => p.fields.point),
      companies: fields((p) => p.fields.companies),
      parents: fields((p) => p.fields.parents),
    },
    nodes: count(report.nodes, (n) => n.role),
    civilInheritedPositions: report.inheritedCivil,
    isolatedGroupsBySize: count(report.isolated, (g) => String(g.length)),
  };
};

type Cell = string | number | boolean | null | undefined;

const csv = (header: readonly string[], lines: readonly (readonly Cell[])[]): string =>
  [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(';'))
    .join('\n') + '\n';

export const filesOf = (report: Report): Readonly<Record<string, string>> => {
  const labels = new Map(report.points.map((p) => [p.entity.id, p.entity.label]));
  return {
    'points.csv': csv(
      [
        'id',
        'type',
        'label',
        'geometry',
        'asset_kind',
        'position_precision',
        'in_main',
        'complete',
        'operator',
        'parent',
        'downstream',
        'operator_text',
        'operator_ids',
        'parent_ids',
        'fields_point',
        'fields_companies',
        'fields_parents',
      ],
      report.points.map((p) => [
        p.entity.id,
        p.entity.type,
        p.entity.label,
        p.entity.geometry,
        p.entity.assetKind,
        p.entity.positionPrecision,
        p.inMain,
        p.complete,
        p.operator,
        p.parent,
        p.downstream,
        p.entity.operatorText,
        p.operators.join(' '),
        p.parents.join(' '),
        p.fields.point,
        p.fields.companies,
        p.fields.parents,
      ]),
    ),
    'work.csv': csv(
      ['item', 'entity_id', 'point_label', 'point_ids'],
      report.work.map((w) => [w.item, w.entity, labels.get(w.points[0] ?? ''), w.points.join(' ')]),
    ),
    'nodes.csv': csv(
      ['id', 'role', 'fields'],
      report.nodes.map((n) => [n.id, n.role, n.fields]),
    ),
    // The input of a later decision on external research.
    'records.csv': csv(
      ['item', 'entity_id', 'day', 'document_ids'],
      report.records.map((r) => [r.item, r.entityId, r.day, r.documents.join(' ')]),
    ),
    'groups.csv': csv(
      ['size', 'entity_ids'],
      report.isolated.map((g) => [g.length, g.join(' ')]),
    ),
  };
};

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: { out: { type: 'string', default: 'map-completeness-out' } },
  });
  const { default: pg } = await import('pg');
  const { connectionString } = await import('./db-runtime.ts');
  // The operator role also reads a person, so no owner is absent from the chain.
  const client = new pg.Client({ connectionString: connectionString('app') });
  await client.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const report = await readReport(client, new Date().toISOString().slice(0, 10));
    mkdirSync(values.out, { recursive: true });
    for (const [name, text] of Object.entries(filesOf(report)))
      writeFileSync(join(values.out, name), text);
    console.log(JSON.stringify(summaryOf(report), null, 2));
  } finally {
    await client.end();
  }
};

if (argv[1] === fileURLToPath(import.meta.url)) await main();
