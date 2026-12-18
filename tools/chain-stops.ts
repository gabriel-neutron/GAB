// The measure of the ownership chains of the entities under watch (#1570, spec #1568). Read only:
// it reads the api schema as the operator role, in one transaction that refuses a write.
//
// pnpm chains:stops [--out <folder>] [--release]
//
// The set is the entities under watch of the release that the report names: the rule of
// tools/critical-nodes-replay.ts, with no change. The chains come from the database, because only
// the database holds the searches of a register. The rules are in tools/chain-stops-rules.ts.
//
// With --release, the chains also come from the files of that release, and no database is
// necessary: each person can do the count again. A release holds no search of a register, so it
// gives no stop 4 and no stop 5.
//
// The summary goes to the console: it holds counts only, and no name. The folder gets
// entities.csv (each entity under watch and its stop), chains.csv (each chain) and steps.csv (each
// ownership relation of a chain, with what its share lacks). The files hold identifiers of the
// record and no name.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import {
  SHARE_AS_OF_KEY,
  SHARE_DOCUMENT_DATE_KEY,
  SHARE_KEY,
  shareDateOf,
} from '@gab/proposal/share';

import {
  claimedDays,
  readRelease,
  replay,
  reportRelease,
  REPORT_RELEASE,
  type ReleaseFiles,
} from './critical-nodes-replay.ts';
import {
  chainStops,
  countsOf,
  type Party,
  type RegisterSearch,
  type Result,
  type Step,
  type Watched,
} from './chain-stops-rules.ts';

/** One read of the database, as this measure needs it. */
export interface Reader {
  query(text: string): Promise<{ readonly rows: readonly unknown[] }>;
}

const rows = async <T>(reader: Reader, text: string): Promise<readonly T[]> =>
  (await reader.query(text)).rows as readonly T[];

/** The share in percent: a number, or a plain decimal number as text. Other words give no share. */
export const percentOf = (value: unknown): number | null => {
  const number =
    typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
};

interface Held {
  readonly v?: unknown;
  readonly src?: readonly string[];
}

export const readMeasure = async (reader: Reader, watched: readonly Watched[], today: string) => {
  const parties = await rows<Party>(reader, 'SELECT id, type FROM api.entity');
  const owns = await rows<{
    id: string;
    owner: string;
    owned: string;
    validFrom: string | null;
    validTo: string | null;
    sources: readonly string[];
    share: Held | null;
    date: Held | null;
    asOf: Held | null;
  }>(
    reader,
    `SELECT id, src_id AS owner, dst_id AS owned, valid_from::text AS "validFrom",
       valid_to::text AS "validTo", sources::text[] AS sources,
       attrs -> '${SHARE_KEY}' AS share, attrs -> '${SHARE_DOCUMENT_DATE_KEY}' AS date,
       attrs -> '${SHARE_AS_OF_KEY}' AS "asOf"
     FROM api.relation WHERE type = 'owns' AND src_kind = 'entity' AND dst_kind = 'entity'`,
  );
  const designations = await rows<{ id: string; from: string | null; to: string | null }>(
    reader,
    `SELECT src_id AS id, valid_from::text AS "from", valid_to::text AS "to"
     FROM api.relation WHERE type = 'designated_by' AND src_kind = 'entity'`,
  );
  const aliases = await rows<{ absorbed: string; survivor: string }>(
    reader,
    'SELECT absorbed_id AS absorbed, survivor_id AS survivor FROM api.entity_alias',
  );
  const documents = await rows<{ id: string; day: string | null }>(
    reader,
    'SELECT id::text AS id, retrieved_at::text AS day FROM api.document',
  );
  // The record can be older than this measure: the whole row is read, so a database with no
  // register columns gives no search of a register, and each such chain is "not searched".
  const [view] = await rows<{ held: boolean }>(
    reader,
    `SELECT to_regclass('api.search_record') IS NOT NULL AS held`,
  );
  const records = view?.held
    ? await rows<{ row: Readonly<Record<string, unknown>> }>(
        reader,
        'SELECT to_jsonb(s) AS row FROM api.search_record s',
      )
    : [];
  const searches = records.flatMap(({ row }): RegisterSearch[] => {
    const kind = row['register_case'];
    if (row['item'] !== 'parent' || (kind !== 'not_published' && kind !== 'no_record')) return [];
    return [
      {
        entityId: String(row['entity_id']),
        case: kind,
        register: String(row['register']),
        searchedOn: String(row['searched_on']),
        createdAt: String(row['created_at']),
      },
    ];
  });

  const steps = owns.map((one): Step => ({
    id: one.id,
    owner: one.owner,
    owned: one.owned,
    validFrom: one.validFrom,
    validTo: one.validTo,
    sources: one.sources,
    sharePct: percentOf(one.share?.v),
    shareSources: one.share?.src ?? [],
    shareDocumentDate: shareDateOf(one.date?.v, one.asOf?.v),
  }));
  const result = chainStops({
    watched,
    parties,
    steps,
    designated: new Set(
      designations
        .filter(
          (one) => (one.from === null || one.from <= today) && (one.to === null || one.to >= today),
        )
        .map((one) => one.id),
    ),
    searches,
    aliases: new Map(aliases.map((one) => [one.absorbed, one.survivor])),
    today,
  });
  return {
    result,
    readDays: new Map(documents.map((one) => [one.id, one.day])),
    registerSearches: searches.length,
  };
};

type Measure = Awaited<ReturnType<typeof readMeasure>>;

/** A cell of a release file, or null when it is empty. */
const filled = (cell: string | undefined): string | null =>
  cell === undefined || cell === '' ? null : cell;

/** The start and the end of each relation of a release: the day of the row, or failing that the
 * day that a later act gives as a claim of the relation. */
export const releaseBounds = (claims: ReleaseFiles['claims']) => {
  const days = claimedDays(claims);
  return (row: Readonly<Record<string, string>>) => ({
    validFrom: filled(row['valid_from']) ?? days.get(`${row['id'] ?? ''}/valid_from`)?.day ?? null,
    validTo: filled(row['valid_to']) ?? days.get(`${row['id'] ?? ''}/valid_to`)?.day ?? null,
  });
};

/** The ownership relations of a release as steps, and the day of the read of each document. */
export const releaseSteps = ({ relations, claims }: ReleaseFiles) => {
  // The claims of each relation: the share, its documents and the day of each read.
  const readDays = new Map<string, string | null>();
  const values = new Map<string, { value: string; documents: string[] }>();
  for (const claim of claims) {
    const document = claim['document_id'] ?? '';
    if (document !== '') readDays.set(document, filled(claim['document_read_on']));
    if (claim['subject_kind'] !== 'relation') continue;
    const key = `${claim['subject_id'] ?? ''} ${claim['attribute'] ?? ''}`;
    const held = values.get(key) ?? { value: claim['value'] ?? '', documents: [] };
    // A claim has one row for each cited passage: a document counts one time.
    if (document !== '' && !held.documents.includes(document)) held.documents.push(document);
    values.set(key, held);
  }
  const bounds = releaseBounds(claims);
  const steps = relations
    .filter((row) => row['type'] === 'owns')
    .map((row): Step => {
      const id = row['id'] ?? '';
      const share = values.get(`${id} ${SHARE_KEY}`);
      const date = values.get(`${id} ${SHARE_DOCUMENT_DATE_KEY}`)?.value;
      const asOf = values.get(`${id} ${SHARE_AS_OF_KEY}`)?.value;
      return {
        id,
        owner: row['from_id'] ?? '',
        owned: row['to_id'] ?? '',
        ...bounds(row),
        sources: (row['document_ids'] ?? '').split(/[\s|;,]+/).filter((one) => one !== ''),
        sharePct: percentOf(share?.value),
        shareSources: share?.documents ?? [],
        shareDocumentDate: shareDateOf(date, asOf),
      };
    });
  return { steps, readDays };
};

/** What a release gives for the ownership test beside its three main files (#1575): the searches
 * of a register, and the owned parties with an owner that is a natural person with no designation
 * and that the release does not hold. Each such owner is a party of its own, with no identifier of
 * the record, and its step has no source and no share. */
export interface ReleaseExtras {
  readonly searches?: readonly RegisterSearch[];
  readonly hiddenPersonOwners?: readonly string[];
}

/** The measure on the files of one release, with no database. `today` is the day of the release. */
export const releaseMeasure = (
  files: ReleaseFiles,
  watched: readonly Watched[],
  today: string,
  { searches = [], hiddenPersonOwners = [] }: ReleaseExtras = {},
): Measure => {
  const { entities, relations, claims } = files;
  const { steps, readDays } = releaseSteps(files);
  const bounds = releaseBounds(claims);
  const hidden = hiddenPersonOwners.map((owned, at) => ({
    party: { id: `hidden-person-${String(at)}`, type: 'person' },
    step: {
      id: `hidden-step-${String(at)}`,
      owner: `hidden-person-${String(at)}`,
      owned,
      validFrom: null,
      validTo: null,
      sources: [],
      sharePct: null,
      shareSources: [],
      shareDocumentDate: null,
    } satisfies Step,
  }));
  const result = chainStops({
    watched,
    parties: [
      ...entities.map((row) => ({ id: row['id'] ?? '', type: row['type'] ?? '' })),
      ...hidden.map((one) => one.party),
    ],
    steps: [...steps, ...hidden.map((one) => one.step)],
    designated: new Set(
      relations
        .filter((row) => row['type'] === 'designated_by')
        .filter((row) => {
          const { validFrom, validTo } = bounds(row);
          return (
            (validFrom === null || validFrom <= today) && (validTo === null || validTo >= today)
          );
        })
        .map((row) => row['from_id'] ?? ''),
    ),
    searches,
    aliases: new Map(),
    today,
  });
  return { result, readDays, registerSearches: searches.length };
};

export const summaryOf = (
  measure: Measure,
  release: string,
  readAt: string,
  chainsFrom: 'the database' | 'the release' = 'the database',
) => ({
  release,
  chainsFrom,
  readAt,
  registerSearchesInTheRecord: measure.registerSearches,
  ...countsOf(measure.result, measure.readDays),
  notes: [
    chainsFrom === 'the database'
      ? 'The set comes from the release. The chains come from the database at the time of the read.'
      : 'The set and the chains come from the release. A release holds no search of a register, so it gives no stop 4 and no stop 5.',
    'Each entity under watch is in exactly one line of byEntity. An entity with chains that end at different stops is in severalStops.',
    'Stop 6 (not searched) is a count of its own. A search of the held documents only is no search of a register.',
    'A state body ends a chain at stop 1 with each share, and the share class of the chain shows a small one. A designated company is of the state only with a state share of 50% or more.',
    'A company never ends at stop 3: no fact of the record shows that a company has no controlling holder.',
    'A relation with no end date is current. A chain does not account for the part of a company that no recorded owner holds.',
    'The date of the document of a share is the attribute share_document_date of the relation, or else the older attribute share_as_of of the same date.',
  ],
});

export type Cell = string | number | boolean | null | undefined;

export const csv = (header: readonly string[], lines: readonly (readonly Cell[])[]): string =>
  [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(';'))
    .join('\n') + '\n';

export const filesOf = (
  { entities, chains }: Result,
  readDays: ReadonlyMap<string, string | null>,
): Readonly<Record<string, string>> => {
  const steps = new Map(chains.flatMap((one) => one.steps).map((one) => [one.id, one]));
  return {
    'entities.csv': csv(
      ['entity_id', 'layer', 'stop', 'stops', 'weakest_share'],
      entities.map((one) => [one.id, one.layer, one.stop, one.stops.join(' '), one.share]),
    ),
    'chains.csv': csv(
      [
        'entity_id',
        'end_id',
        'stop',
        'steps',
        'weakest_share',
        'end_designated',
        'ring',
        'register',
        'searched_on',
        'relation_ids',
      ],
      chains.map((one) => [
        one.entity,
        one.end,
        one.stop,
        one.steps.length,
        one.share,
        one.endDesignated,
        one.ring,
        one.register,
        one.searchedOn,
        one.steps.map((step) => step.id).join(' '),
      ]),
    ),
    'steps.csv': csv(
      [
        'relation_id',
        'owner_id',
        'owned_id',
        'sources',
        'share_pct',
        'share_documents',
        'share_document_date',
        'share_read_days',
      ],
      [...steps.values()].map((one) => [
        one.id,
        one.owner,
        one.owned,
        one.sources.join(' '),
        one.sharePct,
        one.shareSources.join(' '),
        one.shareDocumentDate,
        one.shareSources.map((id) => readDays.get(id) ?? '').join(' '),
      ]),
    ),
  };
};

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: {
      out: { type: 'string', default: 'chain-stops-out' },
      release: { type: 'boolean', default: false },
    },
  });
  const write = (measure: Measure, readAt: string): void => {
    mkdirSync(values.out, { recursive: true });
    for (const [name, text] of Object.entries(filesOf(measure.result, measure.readDays)))
      writeFileSync(join(values.out, name), text);
    const from = values.release ? 'the release' : 'the database';
    console.log(JSON.stringify(summaryOf(measure, REPORT_RELEASE.tag, readAt, from), null, 2));
  };
  const files = readRelease(await reportRelease());
  const nodes = replay(files).filter((one) => one.a && one.b && one.c);
  const now = new Date().toISOString();
  if (values.release) {
    // The day of the release is in its tag.
    write(releaseMeasure(files, nodes, REPORT_RELEASE.tag.slice(5, 15)), now);
    return;
  }
  const { default: pg } = await import('pg');
  const { connectionString } = await import('./db-runtime.ts');
  // The operator role also reads a person, so no owner is absent from a chain.
  const client = new pg.Client({ connectionString: connectionString('app') });
  await client.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    write(await readMeasure(client, nodes, now.slice(0, 10)), now);
  } finally {
    await client.end();
  }
};

if (argv[1] === fileURLToPath(import.meta.url)) await main();
