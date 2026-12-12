// Computes each result of part 5 of the report from the files of one data release (#1575, spec
// #1568). No database and no network: each person can do each count again.
//
// pnpm part5:counts [<folder of a release>] [--out <folder>]
//
// With no folder, the command reads the release that the report names
// (tools/critical-nodes-replay.ts), which it downloads once and checks. The rules, and what each
// result is, are in tools/part5-counts-rules.ts.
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
import { readRelease, releaseRows, reportRelease } from './critical-nodes-replay.ts';
import { part5Counts, type Part5, type Part5Files } from './part5-counts-rules.ts';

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

/** The summary: each count, and no row of one entity. */
export const summaryOf = (counts: Part5, release: string): unknown =>
  JSON.parse(
    JSON.stringify({ release, ...counts, entities: undefined }, (key, value: unknown) =>
      key === 'rows' ? undefined : value,
    ),
  );

const main = async (): Promise<void> => {
  const { values, positionals } = parseArgs({
    args: argv.slice(2),
    options: { out: { type: 'string', default: 'part5-counts-out' } },
    allowPositionals: true,
  });
  const folder = positionals[0] ?? (await reportRelease());
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as {
    version?: unknown;
    date?: unknown;
  };
  if (!isDay(manifest.date)) throw new Error('The manifest of the release gives no day.');
  const counts = part5Counts(readRelease(folder), readPart5Files(folder), manifest.date);
  const release = `${String(manifest.version)} of ${manifest.date}`;
  mkdirSync(values.out, { recursive: true });
  for (const [name, text] of Object.entries(filesOf(counts)))
    writeFileSync(join(values.out, name), text);
  writeFileSync(
    join(values.out, 'counts.json'),
    `${JSON.stringify({ release, ...counts }, null, 2)}\n`,
  );
  console.log(JSON.stringify(summaryOf(counts, release), null, 2));
};

if (argv[1] === fileURLToPath(import.meta.url)) await main();
