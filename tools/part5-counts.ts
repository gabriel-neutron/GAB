// Computes each result of part 5 of the report from the files of one data release (#1575, spec
// #1568). No database and no network: each person can do each count again.
//
// pnpm part5:counts [<folder of a release>] [--set <folder of a release> | --set report]
//   [--out <folder>] [--report-data <file>]
//
// With no folder, the command reads the release that the report names
// (tools/critical-nodes-replay.ts), which it downloads once and checks. The rules, and what each
// result is, are in tools/part5-counts-rules.ts.
//
// With --set, the entities under watch come from a second release, and the chains from the first
// one: the report names one release for its set, and the record grows after it. `--set report` is
// the release that the report names. The output states the release of the set and the release of
// the chains.
//
// With --report-data, the command also writes the data file of the figure of the report (counts
// and classes only) to that file.
//
// The summary goes to the console: counts only, and no name. The folder gets counts.json (each
// result with its denominator) and one CSV file for each table of the report. The files hold
// identifiers of the release and no name.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { isDay } from '@gab/proposal/day';

import { csv } from './chain-stops.ts';
import {
  readRelease,
  releaseRows,
  REPORT_RELEASE,
  reportRelease,
} from './critical-nodes-replay.ts';
import { part5Counts, watchedOf, type Part5, type Part5Files } from './part5-counts-rules.ts';

/** The three files of the ownership test in a release folder. An absent file is null. */
export const readPart5Files = (folder: string): Part5Files => {
  const read = (name: string) =>
    existsSync(join(folder, name)) ? releaseRows(readFileSync(join(folder, name), 'utf8')) : null;
  return {
    searches: read('register-searches.csv'),
    coverage: read('chain-coverage.csv'),
    hiddenOwners: read('hidden-owners.csv'),
  };
};

const STOPS = ['stop1', 'stop2', 'stop3', 'stop4', 'stop5'] as const;
const STOP6_PARTS = [
  'searchedTheChainStaysOpen',
  'noSearchWasMade',
  'notInTheCoverageFile',
] as const;

/** The CSV files of the report, by name. Each count has its denominator on its line. */
export const filesOf = (counts: Part5): Readonly<Record<string, string>> => {
  const { whereChainsEnd, stateHoldings, ownerChanges, ownershipRules, threshold, hypothesis } =
    counts;
  const tables = [['All', whereChainsEnd.all], ...Object.entries(whereChainsEnd.byLayer)] as const;
  const group = (name: string, one: typeof hypothesis.documentedOwner) => [
    [`${name}: entities`, one.entities, hypothesis.entitiesUnderWatch],
    [`${name}: designated by all three regimes`, one.designatedByAllThreeRegimes, one.entities],
    [`${name}: designated by two or more regimes`, one.designatedByTwoOrMoreRegimes, one.entities],
  ];
  return {
    'where-chains-end.csv': csv(
      ['layer', 'stop', 'part', 'entities', 'denominator'],
      tables.flatMap(([layer, table]) => [
        ...STOPS.map((stop) => [layer, stop, '', table[stop], table.entities]),
        [layer, 'stop6', 'all', table.stop6.entities, table.entities],
        ...STOP6_PARTS.map((part) => [layer, 'stop6', part, table.stop6[part], table.entities]),
      ]),
    ),
    'stop6-classes.csv': csv(
      ['layer', 'group', 'class', 'entities', 'denominator'],
      tables.flatMap(([layer, table]) =>
        (['searched', 'notSearched'] as const).flatMap((group) =>
          Object.entries(table.stop6[`${group}ByClass`]).map(([name, entities]) => [
            layer,
            group,
            name,
            entities,
            table.stop6.entities,
          ]),
        ),
      ),
    ),
    'stop6-reasons.csv': csv(
      ['layer', 'part', 'reason', 'country', 'entities', 'denominator'],
      whereChainsEnd.stop6.rows.map((one) => [
        one.layer,
        one.part,
        one.reason,
        one.country,
        one.entities,
        whereChainsEnd.stop6.entities,
      ]),
    ),
    'entities.csv': csv(
      [
        'entity_id',
        'layer',
        'type',
        'stop',
        'marks',
        'branch_stops',
        'regimes_in_force',
        'stop6_part',
        'stop6_class',
        'stop6_reason',
        'stop6_country',
      ],
      counts.entities.map((one) => [
        one.id,
        one.layer,
        one.type,
        one.stop,
        one.marks,
        one.branchStops.join(' '),
        one.regimes,
        one.stop6?.part,
        one.stop6?.class,
        one.stop6?.reason,
        one.stop6?.country,
      ]),
    ),
    'state-holdings.csv': csv(
      [
        'relation_id',
        'state_body_id',
        'owned_id',
        'state',
        'share_pct',
        'share_document_date',
        'share_document_types',
        'from_a_company_disclosure',
      ],
      stateHoldings.rows.map((one) => [
        one.relation,
        one.stateBody,
        one.owned,
        one.state,
        one.sharePct,
        one.shareDocumentDate,
        one.shareDocumentTypes,
        one.fromACompanyDisclosure,
      ]),
    ),
    'owner-changes.csv': csv(
      ['window', 'count', 'parties', 'denominator'],
      [
        ...ownerChanges.windows.flatMap((one) =>
          (
            [
              'partiesWithAChangeBefore',
              'partiesWithAChangeOnTheDesignationDay',
              'partiesWithAChangeAfter',
              'partiesWithAChange',
              'partiesWhoseChangesAllComeFromOnePartyToTheConflict',
              'partiesWithAFirstDatedHolder',
            ] as const
          ).map((name) => [
            `${String(one.days)} days`,
            name,
            one[name],
            ownerChanges.denominators.withADatedDesignation,
          ]),
        ),
        [
          'baseline',
          'partiesWithAChange',
          ownerChanges.baseline.partiesWithAChange,
          ownerChanges.denominators.withADatedDesignation,
        ],
        ...Object.entries(ownerChanges.denominators).map(([name, value]) => [
          'denominators',
          name,
          value,
          ownerChanges.denominators.parties,
        ]),
      ],
    ),
    'ownership-rules.csv': csv(
      [
        'entity_id',
        'layer',
        'us_first_run',
        'eu_first_run',
        'uk_first_run',
        'us_second_run',
        'eu_second_run',
        'uk_second_run',
        'differs_in_the_first_run',
        'differs_in_the_second_run',
      ],
      ownershipRules.rows.map((one) => [
        one.id,
        one.layer,
        one.first.us,
        one.first.eu,
        one.first.uk,
        one.second.us,
        one.second.eu,
        one.second.uk,
        one.differsInTheFirstRun,
        one.differsInTheSecondRun,
      ]),
    ),
    'decisions.csv': csv(
      ['result', 'value', 'denominator'],
      [
        [
          'threshold: entities with documented shares that reach a designated holder',
          threshold.entitiesWithDocumentedSharesThatReachADesignatedHolder,
          ownershipRules.entitiesUnderWatch,
        ],
        [
          'threshold: of these, with a different result from two regimes',
          threshold.ofTheseWithADifferentResultFromTwoRegimes,
          threshold.entitiesWithDocumentedSharesThatReachADesignatedHolder,
        ],
        ['threshold: reached', threshold.reached, ''],
        ...group('hypothesis, documented owner (stop 1, 2 or 3)', hypothesis.documentedOwner),
        ...group('hypothesis, no owner documented (stop 4 or 5)', hypothesis.noOwnerDocumented),
        ...group('hypothesis, second cut, documented owner', hypothesis.secondCut.documentedOwner),
        ...group('hypothesis, not searched (stop 6, in no group)', hypothesis.notSearched),
        ['hypothesis: result', hypothesis.result, ''],
        ['hypothesis, second cut: result', hypothesis.secondCut.result, ''],
      ],
    ),
  };
};

/** The data file of the figure of the report, as CSV with commas: one row for each layer and stop,
 * and for stop 6 one row for each class of reason. Each layer has its own row "All". Counts and
 * classes only: no identifier and no name. `day` is the day of the chains, and `set` is the
 * release of the entities under watch. */
export const reportDataOf = (counts: Part5, releases: Releases): string => {
  // Such an entity has no chain to read: at stop 6 it would show as an entity with no search.
  if (counts.whereChainsEnd.entitiesOfTheSetThatTheReleaseDoesNotHold > 0)
    throw new Error('The release of the chains does not hold each entity of the set.');
  const tables = [
    ['All', counts.whereChainsEnd.all],
    ...Object.entries(counts.whereChainsEnd.byLayer),
  ] as const;
  const lines = tables.flatMap(([layer, table]) => [
    ...STOPS.map((stop) => [layer, stop.slice(4), '', '', table[stop]]),
    ...(['searched', 'notSearched'] as const).flatMap((group) =>
      Object.entries(table.stop6[`${group}ByClass`]).map(([name, entities]) => [
        layer,
        '6',
        group,
        name,
        entities,
      ]),
    ),
  ]);
  return [
    'layer,stop,group,class,entities,day,set',
    ...lines.map((line) => [...line, counts.day, releases.releaseOfTheSet].join(',')),
    '',
  ].join('\n');
};

/** The release that gives the entities under watch, and the release that gives the chains. */
export interface Releases {
  readonly releaseOfTheSet: string;
  readonly releaseOfTheChains: string;
}

/** The summary: each count, and no row of one entity. */
export const summaryOf = (counts: Part5, releases: Releases): unknown =>
  JSON.parse(
    JSON.stringify({ ...releases, ...counts, entities: undefined }, (key, value: unknown) =>
      key === 'rows' ? undefined : value,
    ),
  );

/** The name of a release folder: its version and its day. */
const nameOf = (folder: string): { name: string; day: string } => {
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as {
    version?: unknown;
    date?: unknown;
  };
  if (!isDay(manifest.date)) throw new Error('The manifest of the release gives no day.');
  return { name: `${String(manifest.version)} of ${manifest.date}`, day: manifest.date };
};

const main = async (): Promise<void> => {
  const { values, positionals } = parseArgs({
    args: argv.slice(2),
    options: {
      out: { type: 'string', default: 'part5-counts-out' },
      set: { type: 'string' },
      'report-data': { type: 'string' },
    },
    allowPositionals: true,
  });
  const folder = positionals[0] ?? (await reportRelease());
  const setFolder = values.set === 'report' ? await reportRelease() : values.set;
  const chains = nameOf(folder);
  const counts = part5Counts(
    readRelease(folder),
    readPart5Files(folder),
    chains.day,
    setFolder === undefined ? undefined : watchedOf(readRelease(setFolder)),
  );
  const releases: Releases = {
    releaseOfTheSet:
      values.set === 'report'
        ? REPORT_RELEASE.tag
        : setFolder === undefined
          ? chains.name
          : nameOf(setFolder).name,
    releaseOfTheChains: chains.name,
  };
  mkdirSync(values.out, { recursive: true });
  for (const [name, text] of Object.entries(filesOf(counts)))
    writeFileSync(join(values.out, name), text);
  writeFileSync(
    join(values.out, 'counts.json'),
    `${JSON.stringify({ ...releases, ...counts }, null, 2)}\n`,
  );
  if (values['report-data'] !== undefined)
    writeFileSync(values['report-data'], reportDataOf(counts, releases));
  console.log(JSON.stringify(summaryOf(counts, releases), null, 2));
};

if (argv[1] === fileURLToPath(import.meta.url)) await main();
