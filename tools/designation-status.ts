// Checks again the status of each designation that the ownership test uses (#1571, spec #1568).
// Read only: it writes nothing to the record.
//
// pnpm designations:check [--on <day>] [--lists <folder>] [--release <folder>] [--out <folder>]
//
// The set is the entities under watch of the release that the report names (the rule of
// tools/critical-nodes-replay.ts, with no change) and each holder that a chain of ownership
// reaches. The statuses come from the database, read as the operator role in one transaction that
// refuses a write. With --release, they come from the files of a release folder, and no database
// is necessary: each person can do the check again on the frozen release of the report.
//
// The run reads the three official list files from their publishers: the OFAC SDN list, the UK
// Sanctions List and the EU consolidated financial sanctions file. With --lists, it reads sdn.csv,
// uk.csv and eu.csv from a folder, to check again an earlier day from saved files. A file that is
// absent or that the publisher refuses leaves its designations as "list not read": they never
// count as checked.
//
// --on is the day of the check, today when absent. It decides which ownership relations are
// current, and whether an interval agrees with its status. The list files are those of the run.
//
// The summary goes to the console: counts only, and no name. The folder gets findings.csv: each
// designation that changed after its last read, and each one that the run could not check, with
// identifiers of the record and no name. The exit code is 1 when a status changed,
// when the record holds a fault, or when the run did not read a list file.
// The rules are in tools/designation-status-rules.ts.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv, exit } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { isDay } from '@gab/proposal/day';
import {
  DESIGNATION_STATUS_KEY,
  LIST_ENTRY_KEY,
  type OfficialList,
} from '@gab/proposal/designation-status';

import {
  claimedDays,
  readRelease,
  replay,
  reportRelease,
  REPORT_RELEASE,
  type ReleaseFiles,
} from './critical-nodes-replay.ts';
import {
  checkStatuses,
  euList,
  scopeOf,
  sdnList,
  ukList,
  type Designation,
  type ListFile,
  type Lists,
  type Ownership,
} from './designation-status-rules.ts';

/** One read of the database, as this check needs it. */
export interface Reader {
  query(text: string): Promise<{ readonly rows: readonly unknown[] }>;
}

const rows = async <T>(reader: Reader, text: string): Promise<readonly T[]> =>
  (await reader.query(text)).rows as readonly T[];

interface Held {
  readonly v?: unknown;
  readonly src?: readonly string[];
}

/** What the check reads of the record: each designation, and each ownership relation. */
export interface StatusRecord {
  readonly designations: readonly Designation[];
  readonly owns: readonly Ownership[];
  /** Each merged id, and the entity that holds it today. */
  readonly aliases: ReadonlyMap<string, string>;
}

const newest = (days: readonly (string | null | undefined)[]): string | null =>
  days
    .flatMap((one) => (one ? [one] : []))
    .sort()
    .at(-1) ?? null;

export const readDatabase = async (reader: Reader): Promise<StatusRecord> => {
  const relations = await rows<{
    id: string;
    type: string;
    src: string;
    dst: string;
    validFrom: string | null;
    validTo: string | null;
    status: Held | null;
    entry: Held | null;
  }>(
    reader,
    `SELECT id, type, src_id AS src, dst_id AS dst, valid_from::text AS "validFrom",
       valid_to::text AS "validTo", attrs -> '${DESIGNATION_STATUS_KEY}' AS status,
       attrs -> '${LIST_ENTRY_KEY}' AS entry
     FROM api.relation
     WHERE type IN ('designated_by', 'owns') AND src_kind = 'entity' AND dst_kind = 'entity'`,
  );
  const documents = await rows<{ id: string; day: string | null }>(
    reader,
    'SELECT id::text AS id, retrieved_at::date::text AS day FROM api.document',
  );
  const aliases = await rows<{ absorbed: string; survivor: string }>(
    reader,
    'SELECT absorbed_id AS absorbed, survivor_id AS survivor FROM api.entity_alias',
  );
  const readDay = new Map(documents.map((one) => [one.id, one.day]));
  return {
    designations: relations
      .filter((one) => one.type === 'designated_by')
      .map((one) => ({
        relation: one.id,
        party: one.src,
        act: one.dst,
        validFrom: one.validFrom,
        validTo: one.validTo,
        status: one.status?.v ?? null,
        entryId: one.entry?.v ?? null,
        readOn: newest((one.status?.src ?? []).map((id) => readDay.get(id))),
      })),
    owns: relations
      .filter((one) => one.type === 'owns')
      .map((one) => ({
        owner: one.src,
        owned: one.dst,
        validFrom: one.validFrom,
        validTo: one.validTo,
      })),
    aliases: new Map(aliases.map((one) => [one.absorbed, one.survivor])),
  };
};

const filled = (cell: string | undefined): string | null =>
  cell === undefined || cell === '' ? null : cell;

/** The same read on the files of one release, with no database. */
export const readReleaseRecord = ({ relations, claims }: ReleaseFiles): StatusRecord => {
  // The claims of each relation: the value of each attribute and the day of each read.
  const values = new Map<string, { value: string; days: (string | null)[] }>();
  for (const claim of claims) {
    if (claim['subject_kind'] !== 'relation') continue;
    const key = `${claim['subject_id'] ?? ''} ${claim['attribute'] ?? ''}`;
    const held = values.get(key) ?? { value: claim['value'] ?? '', days: [] };
    held.days.push(filled(claim['document_read_on']));
    values.set(key, held);
  }
  // A later act can give an end day that the relation row does not hold.
  const days = claimedDays(claims);
  const bounds = (row: Readonly<Record<string, string>>) => ({
    validFrom: filled(row['valid_from']) ?? days.get(`${row['id'] ?? ''}/valid_from`)?.day ?? null,
    validTo: filled(row['valid_to']) ?? days.get(`${row['id'] ?? ''}/valid_to`)?.day ?? null,
  });
  return {
    designations: relations
      .filter((row) => row['type'] === 'designated_by')
      .map((row) => {
        const id = row['id'] ?? '';
        const status = values.get(`${id} ${DESIGNATION_STATUS_KEY}`);
        return {
          relation: id,
          party: row['from_id'] ?? '',
          act: row['to_id'] ?? '',
          ...bounds(row),
          status: status?.value ?? null,
          entryId: values.get(`${id} ${LIST_ENTRY_KEY}`)?.value ?? null,
          readOn: newest(status?.days ?? []),
        };
      }),
    owns: relations
      .filter((row) => row['type'] === 'owns')
      .map((row) => ({ owner: row['from_id'] ?? '', owned: row['to_id'] ?? '', ...bounds(row) })),
    aliases: new Map(),
  };
};

/** The designations of the scope: those of each entity under watch and of each reachable holder. */
export const designationsInScope = (
  record: StatusRecord,
  watched: readonly string[],
  on: string,
): Designation[] => {
  const scope = scopeOf({
    watched: watched.map((id) => record.aliases.get(id) ?? id),
    owns: record.owns,
    designated: new Set(record.designations.map((one) => one.party)),
    on,
  });
  return record.designations.filter((one) => scope.has(one.party));
};

// External constraint: the Commission publishes the EU file at this address with a fixed public
// token, which its own page of the file gives to each reader. It is no secret.
const SOURCES: Readonly<Record<OfficialList, { file: string; address: string }>> = {
  ofac_sdn: {
    file: 'sdn.csv',
    address: 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',
  },
  uk_sanctions_list: {
    file: 'uk.csv',
    address: 'https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv',
  },
  eu_fsf: {
    file: 'eu.csv',
    address:
      'https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw',
  },
};

const PARSERS: Readonly<Record<OfficialList, (text: string) => ListFile>> = {
  ofac_sdn: sdnList,
  uk_sanctions_list: ukList,
  eu_fsf: euList,
};

// Origin of the number: the largest file holds 50 MB, and its publisher answers in under a minute.
const FETCH_TIMEOUT_MS = 180_000;

/** The list files of the run, and why each absent one is absent. A file that the run cannot read
 * is never an empty list. */
export const readLists = async (folder: string | undefined) => {
  const lists: Partial<Record<OfficialList, ListFile>> = {};
  const notRead: Partial<Record<OfficialList, string>> = {};
  for (const list of Object.keys(SOURCES) as OfficialList[]) {
    const { file, address } = SOURCES[list];
    try {
      let text: string;
      let fileDay: string | null = null;
      if (folder === undefined) {
        const answer = await fetch(address, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        if (!answer.ok) throw new Error(`the publisher answered ${String(answer.status)}`);
        text = await answer.text();
        const modified = new Date(answer.headers.get('last-modified') ?? '');
        fileDay = Number.isNaN(modified.getTime()) ? null : modified.toISOString().slice(0, 10);
      } else {
        const path = join(folder, file);
        if (!existsSync(path)) throw new Error(`the folder holds no ${file}`);
        text = readFileSync(path, 'utf8');
      }
      const read = PARSERS[list](text);
      // The day that the file writes wins over the day of the HTTP answer.
      lists[list] = { entries: read.entries, fileDay: read.fileDay ?? fileDay };
    } catch (fault) {
      notRead[list] = fault instanceof Error ? fault.message : String(fault);
    }
  }
  return { lists: lists as Lists, notRead };
};

type Check = ReturnType<typeof checkStatuses>;

export const summaryOf = (
  check: Check,
  read: Awaited<ReturnType<typeof readLists>>,
  from: string,
  on: string,
  readAt: string,
) => ({
  release: REPORT_RELEASE.tag,
  statusesFrom: from,
  on,
  readAt,
  listFiles: Object.fromEntries(
    (Object.keys(SOURCES) as OfficialList[]).map((list) => [
      list,
      read.lists[list] === undefined
        ? { read: false, why: read.notRead[list] ?? 'not read' }
        : {
            read: true,
            fileDay: read.lists[list].fileDay,
            entries: read.lists[list].entries.size,
          },
    ]),
  ),
  ...check.counts,
  notes: [
    'changed: the list file disagrees with the status of the record. A person reads the act of the authority or the decision of the court, and proposes the new status.',
    'A list file shows that an entry is absent. It does not show a removal or an annulment.',
    'agree: the list file of the entry was read, and no finding names the designation. Each other designation is in one or more of the other counts.',
    'The EU file is the consolidated list of the Commission. It is not the legal text: the Official Journal is.',
  ],
});

type Cell = string | number | boolean | null | undefined;

const csv = (header: readonly string[], lines: readonly (readonly Cell[])[]): string =>
  [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(';'))
    .join('\n') + '\n';

export const findingsFile = ({ findings }: Check): string =>
  csv(
    ['kind', 'relation_id', 'party_id', 'status', 'list', 'list_entry_id', 'last_read', 'detail'],
    findings.map((one) => [
      one.kind,
      one.relation,
      one.party,
      one.status,
      one.list,
      one.entryId,
      one.readOn,
      one.detail,
    ]),
  );

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    args: argv.slice(2),
    options: {
      on: { type: 'string' },
      lists: { type: 'string' },
      release: { type: 'string' },
      out: { type: 'string', default: 'designation-status-out' },
    },
  });
  const now = new Date().toISOString();
  const on = values.on ?? now.slice(0, 10);
  if (!isDay(on)) throw new Error('--on takes a day, such as 2026-12-31.');
  const watched = replay(readRelease(await reportRelease()))
    .filter((one) => one.a && one.b && one.c)
    .map((one) => one.id);

  let record: StatusRecord;
  if (values.release === undefined) {
    const { default: pg } = await import('pg');
    const { connectionString } = await import('./db-runtime.ts');
    // The operator role also reads a person, so no holder is absent from a chain.
    const client = new pg.Client({ connectionString: connectionString('app') });
    await client.connect();
    try {
      await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      record = await readDatabase(client);
    } finally {
      await client.end();
    }
  } else record = readReleaseRecord(readRelease(values.release));

  const read = await readLists(values.lists);
  const check = checkStatuses(designationsInScope(record, watched, on), read.lists, on);
  mkdirSync(values.out, { recursive: true });
  writeFileSync(join(values.out, 'findings.csv'), findingsFile(check));
  const from = values.release === undefined ? 'the database' : 'the release folder';
  console.log(JSON.stringify(summaryOf(check, read, from, on, now), null, 2));
  if (check.failed) exit(1);
};

if (argv[1] === fileURLToPath(import.meta.url)) await main();
