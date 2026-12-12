// The results of part 5 of the report, from the files of one data release only (#1575, spec #1568).
// Pure rules: no database, no network and no file. The method is Annex A.4 of the report. The
// chains come from tools/chain-stops.ts, and the entities under watch from
// tools/critical-nodes-replay.ts, with no change of their rules.
//
// Each count has its denominator beside it. The results:
// (a) `whereChainsEnd`: each entity under watch has one stop, the stop of highest priority among
//     its branches (2, then 1, 3, 4, 5, 6), by layer. Annex A.4 reads two ends in another way than
//     the measure of the chains, and this file applies it: a designated company of the state ends
//     at stop 2 with the mark "state", and a body of a state other than Russia ends at stop 3 with
//     the mark "other state". Stop 6 is a class of its own, in three parts: a register was searched
//     and the chain stays open, no search was made, and no row in the coverage file.
// (b) `stateHoldings`: each current holding of a state body in a party of a chain. A holding is
//     "from a company disclosure" when a document of its share is a publication of a company.
// (c) `ownerChanges`: the changes of owner or manager near the day of designation. The rule is in
//     `CHANGE_RULE`, and the panel fixed it before the count (comment on issue 1575).
// (d) `ownershipRules`: the share test of the United States, the EU and the United Kingdom, in the
//     two runs of Annex A.4, for each entity under watch whose documented shares reach a designated
//     holder.
// (e) `threshold`: the decision of the spec, with its two counts.
// (f) `hypothesis`: "opacity protects these companies" as a statement that the counts test. The
//     statement, the groups and the classes of the result are in `HYPOTHESIS`, fixed before the
//     count.

import {
  DESIGNATION_STATUS_KEY,
  LIST_ENTRY_KEY,
  listOfEntry,
} from '@gab/proposal/designation-status';

import type { Chain, Layer, Step, Stop, Watched } from './chain-stops-rules.ts';
import { releaseBounds, releaseMeasure, releaseSteps } from './chain-stops.ts';
import {
  ACT_DATES,
  countryCodes,
  daysOf,
  nodeMembers,
  replay,
  type ReleaseFiles,
} from './critical-nodes-replay.ts';

type Row = Readonly<Record<string, string>>;

/** The three files of a release for the ownership test. Null: the release does not hold the file. */
export interface Part5Files {
  readonly searches: readonly Row[] | null;
  readonly coverage: readonly Row[] | null;
  readonly hiddenOwners: readonly Row[] | null;
}

export type Regime = 'us' | 'eu' | 'uk';
const REGIMES: readonly Regime[] = ['us', 'eu', 'uk'];
const REGIME_OF_LIST = { ofac_sdn: 'us', eu_fsf: 'eu', uk_sanctions_list: 'uk' } as const;

const LAYERS: readonly Layer[] = ['Pay', 'Finance', 'Fight'];
/** Annex A.4: the stop of an entity is the stop of highest priority among its branches. */
const PRIORITY: readonly Stop[] = [2, 1, 3, 4, 5, 6];
const TARGET = 'RU';
const STATE = 'state_body';
/** The type of a document that a company publishes: an annual report or a table of shareholders. */
const DISCLOSURE = 'company_publication';
const LEGAL_ACT = 'legal_act';
const HIDDEN_PERSON = 'natural_person_with_no_designation';

/** The threshold of the spec. */
export const THRESHOLD = { entities: 30, different: 10 } as const;

/** The selection rule of the changes of owner or manager, fixed before the count. */
export const CHANGE_RULE = {
  windowDays: [365, 180],
  baseline: { fromDaysBefore: 1095, toDaysBefore: 366 },
  rule: [
    'A party is an entity under watch, or a member of one (a vessel under its manager or owner).',
    'The designation day of a party is the earliest start day of its designation relations, each regime and each status. A relation with no start day takes the date of its act.',
    'A holder is an "owns" or an "operates" relation that points to the party.',
    'A change is the end day of a holder, or the start day of a holder when the party has an earlier holder of the same relation type. Two such days that are equal are one change.',
    'A start day with no earlier holder is a first dated holder. It is no change, and it has its own count.',
    'The main window is 365 days before and 365 days after the designation day. The second window is 180 days. A change on the designation day itself has its own count.',
    'The baseline is the 730 days that end 366 days before the designation day: the same length as the main window.',
    'These are counts and they show no cause. The day of a relation can be the day of a document and not the day of a transfer: the count cannot tell them apart.',
  ],
} as const;

/** The hypothesis as a statement that the counts test, fixed before the count. */
export const HYPOTHESIS = {
  statement:
    'Among the entities under watch with a search, an entity with no owner documented (stop 4 or 5: a register was searched) is designated in force by fewer of the three regimes than an entity with a documented owner (stop 1, 2 or 3).',
  minimumGroup: 30,
  marginPoints: 10,
  classes: {
    not_testable:
      'A group has fewer than 30 entities. This is a result about the method: it says nothing about opacity.',
    supported:
      'The share designated by all three regimes is lower by more than 10 points in the group with no owner documented. The counts are consistent with the statement, and they show no cause.',
    not_supported: 'Each other case.',
  },
} as const;

/** The classes of the reasons of stop 6, in two groups that are never added: a register was
 * searched and the chain stays open, and no search was made. The classes are a rule on the words of
 * chain-coverage.csv, on the type of the entity and on its steps. They are no stop of Annex A.4. */
export const STOP6_CLASSES = {
  searched: [
    'searched_shareholders_need_a_fee_or_a_sign_in',
    'searched_owner_is_a_person_that_the_record_does_not_hold',
    'searched_other_reason',
  ],
  notSearched: [
    'register_refused_the_tool',
    'register_did_not_answer',
    'register_or_country_unknown',
    'country_below_the_floor',
    'register_needs_a_fee_or_a_sign_in',
    'vessel',
    'no_identifier',
    'open_list_only',
    'register_not_tried',
    'owner_named_and_not_searched',
    'natural_person',
    'other_reason',
    'no_reason_recorded',
  ],
} as const;
export type Stop6Class = (typeof STOP6_CLASSES)[keyof typeof STOP6_CLASSES][number];

/** The class of one entity at stop 6. `hasStep`: a source names an owner of the entity, and the
 * chain stays open above this owner. The first rule that applies gives the class. */
export const stop6Class = (one: {
  readonly part: string;
  readonly reason: string;
  readonly type: string;
  readonly hasStep: boolean;
}): Stop6Class => {
  const has = (words: RegExp): boolean => words.test(one.reason);
  if (one.part === 'searchedTheChainStaysOpen') {
    if (has(/payment_or_sign_in/)) return 'searched_shareholders_need_a_fee_or_a_sign_in';
    if (has(/natural_person/)) return 'searched_owner_is_a_person_that_the_record_does_not_hold';
    return 'searched_other_reason';
  }
  if (one.part === 'notInTheCoverageFile') {
    if (one.hasStep) return 'owner_named_and_not_searched';
    return one.type === 'vessel' ? 'vessel' : 'no_reason_recorded';
  }
  if (has(/^not_a_company: vessel/)) return 'vessel';
  if (has(/^not_a_company: natural person/)) return 'natural_person';
  if (has(/captcha|bot filter/i)) return 'register_refused_the_tool';
  if (has(/^tool_fault/)) return 'register_did_not_answer';
  if (has(/^payment_or_sign_in/)) return 'register_needs_a_fee_or_a_sign_in';
  if (has(/^country_below_floor/)) return 'country_below_the_floor';
  if (has(/unknown/)) return 'register_or_country_unknown';
  if (has(/^no_identifier|no number in the record/)) return 'no_identifier';
  if (has(/open-data list/)) return 'open_list_only';
  if (has(/not probed|registered outside/)) return 'register_not_tried';
  return 'other_reason';
};

const DAY_MS = 86_400_000;
/** The days from one day to another: negative when `to` is before `from`. */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

const tally = <T>(values: readonly T[], keyOf: (value: T) => string): Record<string, number> => {
  const held: Record<string, number> = {};
  for (const value of values) held[keyOf(value)] = (held[keyOf(value)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(held).sort(([a], [b]) => a.localeCompare(b)));
};

const push = <K, V>(into: Map<K, V[]>, key: K, value: V): void => {
  into.set(key, [...(into.get(key) ?? []), value]);
};

const share = (part: number, whole: number): number | null =>
  whole === 0 ? null : Math.round((part / whole) * 1000) / 10;

type RuleResult = 'applies' | 'does_not_apply' | 'joint_arrangement_not_shown';

/** The entities under watch of a release: the rule of tools/critical-nodes-replay.ts. */
export const watchedOf = (files: ReleaseFiles): Watched[] =>
  replay(files)
    .filter((one) => one.a && one.b && one.c)
    .map(({ id, layer }) => ({ id, layer }));

/** The results of part 5 on the files of one release. `day` is the day of the release. `set` is
 * the entities under watch when they come from another release: the report names one release for
 * its set, and the record grows after it. With no `set`, the set comes from `files`. */
export const part5Counts = (
  files: ReleaseFiles,
  extra: Part5Files,
  day: string,
  set?: readonly Watched[],
) => {
  const { entities, relations, claims } = files;
  const bounds = releaseBounds(claims);
  const typeOf = new Map(entities.map((one) => [one['id'] ?? '', one['type'] ?? '']));
  const isCurrent = (one: { validFrom: string | null; validTo: string | null }): boolean =>
    (one.validFrom === null || one.validFrom <= day) &&
    (one.validTo === null || one.validTo >= day);

  // What the claims give: the attributes of each subject, and the types of the documents of each
  // relation and of each share.
  const attribute = new Map<string, string>();
  const documentTypes = new Map<string, Set<string>>();
  const shareTypes = new Map<string, Set<string>>();
  const add = (into: Map<string, Set<string>>, key: string, value: string): void => {
    into.set(key, (into.get(key) ?? new Set()).add(value));
  };
  for (const claim of claims) {
    const subject = claim['subject_id'] ?? '';
    const name = claim['attribute'] ?? '';
    const type = claim['document_type'] ?? '';
    if (claim['claim_kind'] === 'relation') add(documentTypes, claim['claim_id'] ?? '', type);
    else if (!attribute.has(`${subject} ${name}`))
      attribute.set(`${subject} ${name}`, claim['value'] ?? '');
    if (claim['subject_kind'] === 'relation' && name === 'share_pct')
      add(shareTypes, subject, type);
  }
  const countriesOf = (id: string): string[] =>
    ['country', 'registration_jurisdiction'].flatMap((name) =>
      countryCodes(attribute.get(`${id} ${name}`) ?? ''),
    );
  const actDay = (act: string): string | null => {
    const name = ACT_DATES.find((one) => attribute.has(`${act} ${one}`));
    const days = name === undefined ? [] : daysOf(attribute.get(`${act} ${name}`) ?? '');
    return days.filter((one) => /^\d{4}-\d{2}-\d{2}$/.test(one)).sort()[0] ?? null;
  };

  // The designations. In force: the interval holds the day of the release, and the status is not
  // "removed" or "annulled". The regime comes from the form of the identifier of the list entry.
  const designations = relations
    .filter((row) => row['type'] === 'designated_by')
    .map((row) => {
      const id = row['id'] ?? '';
      const between = bounds(row);
      const status = attribute.get(`${id} ${DESIGNATION_STATUS_KEY}`) ?? null;
      const list = listOfEntry(attribute.get(`${id} ${LIST_ENTRY_KEY}`) ?? '');
      return {
        party: row['from_id'] ?? '',
        day: between.validFrom ?? actDay(row['to_id'] ?? ''),
        status,
        inForce: isCurrent(between) && status !== 'removed' && status !== 'annulled',
        regime: list === null ? null : REGIME_OF_LIST[list],
      };
    });
  const designationsOf = new Map<string, (typeof designations)[number][]>();
  for (const one of designations) push(designationsOf, one.party, one);
  const inForce = designations.filter((one) => one.inForce);
  const listed: Record<Regime | 'any', Set<string>> = {
    us: new Set(),
    eu: new Set(),
    uk: new Set(),
    any: new Set(inForce.map((one) => one.party)),
  };
  for (const one of inForce) if (one.regime !== null) listed[one.regime].add(one.party);
  const regimesOf = (id: string): number => REGIMES.filter((one) => listed[one].has(id)).length;

  // The set and the chains.
  const watched = set ?? watchedOf(files);
  const hidden = extra.hiddenOwners ?? [];
  const measure = releaseMeasure(files, watched, day, {
    searches: (extra.searches ?? []).flatMap((row) => {
      const kind = row['case'];
      if (kind !== 'not_published' && kind !== 'no_record') return [];
      return [
        {
          entityId: row['entity_id'] ?? '',
          case: kind,
          register: row['register'] ?? '',
          searchedOn: row['searched_on'] ?? '',
          createdAt: row['recorded_at'] ?? '',
        },
      ];
    }),
    hiddenPersonOwners: hidden
      .filter((row) => row['owner_class'] === HIDDEN_PERSON)
      .map((row) => row['owned_id'] ?? ''),
  });
  // One step for each owner and owned party: two relations of one holding never add their
  // shares. The step with a share stays, then the one with the newest date of the document.
  const allSteps = releaseSteps(files).steps;
  const rank = (step: Step): string =>
    `${step.sharePct === null ? '0' : '1'} ${step.shareDocumentDate ?? ''}`;
  const pairs = new Map<string, Step>();
  for (const step of allSteps.filter(isCurrent)) {
    const key = `${step.owner} ${step.owned}`;
    const held = pairs.get(key);
    if (held === undefined || rank(step) > rank(held)) pairs.set(key, step);
  }
  const steps = [...pairs.values()];
  const currentSteps = allSteps.filter(isCurrent).length;

  // (a) Where the chains end, as Annex A.4 reads each end.
  const viewOf = (chain: Chain): { stop: Stop; mark: '' | 'state' | 'other state' } => {
    if (chain.stop !== 1) return { stop: chain.stop, mark: '' };
    if (chain.endDesignated) return { stop: 2, mark: 'state' };
    const codes = typeOf.get(chain.end) === STATE ? countriesOf(chain.end) : [];
    return codes.length > 0 && !codes.includes(TARGET)
      ? { stop: 3, mark: 'other state' }
      : { stop: 1, mark: '' };
  };
  const branches = measure.result.chains.map((chain) => ({ chain, ...viewOf(chain) }));
  const branchesOf = new Map<string, (typeof branches)[number][]>();
  for (const one of branches) push(branchesOf, one.chain.entity, one);
  const coverageOf = new Map((extra.coverage ?? []).map((row) => [row['entity_id'] ?? '', row]));

  const rows = measure.result.entities.map((entity) => {
    const own = branchesOf.get(entity.id) ?? [];
    const stop = PRIORITY.find((one) => own.some((branch) => branch.stop === one)) ?? 6;
    const coverage = coverageOf.get(entity.id);
    const ownSteps = own.flatMap((one) => one.chain.steps);
    const type = typeOf.get(entity.id) ?? '';
    const part =
      coverage === undefined
        ? ('notInTheCoverageFile' as const)
        : coverage['searched'] === 'yes'
          ? ('searchedTheChainStaysOpen' as const)
          : ('noSearchWasMade' as const);
    const reason =
      [coverage?.['reason'], coverage?.['result']].find((one) => (one ?? '') !== '') ?? '';
    return {
      id: entity.id,
      layer: entity.layer,
      type,
      stop,
      marks: [...new Set(own.filter((one) => one.stop === stop).map((one) => one.mark))]
        .filter((one) => one !== '')
        .join(' '),
      branchStops: own.map((one) => one.stop).sort(),
      regimes: regimesOf(entity.id),
      /** For stop 6 only. */
      stop6:
        stop !== 6
          ? null
          : {
              part,
              reason,
              country: coverage?.['country'] ?? '',
              class: stop6Class({ part, reason, type, hasStep: ownSteps.length > 0 }),
            },
      /** Each ownership step of its chains cites legal acts only. False with no step. */
      legalActsOnly:
        ownSteps.length > 0 &&
        ownSteps.every((step) => {
          const types = [...(documentTypes.get(step.id) ?? [])];
          return types.length > 0 && types.every((one) => one === LEGAL_ACT);
        }),
    };
  });

  const stopTable = (list: typeof rows) => {
    const open = list.filter((one) => one.stop === 6);
    const part = (name: string) => open.filter((one) => one.stop6?.part === name).length;
    const classes = (names: readonly Stop6Class[]) =>
      Object.fromEntries(
        names.map((name) => [name, open.filter((one) => one.stop6?.class === name).length]),
      ) as Record<Stop6Class, number>;
    return {
      entities: list.length,
      stop1: list.filter((one) => one.stop === 1).length,
      stop2: list.filter((one) => one.stop === 2).length,
      stop3: list.filter((one) => one.stop === 3).length,
      stop4: list.filter((one) => one.stop === 4).length,
      stop5: list.filter((one) => one.stop === 5).length,
      stop6: {
        entities: open.length,
        searchedTheChainStaysOpen: part('searchedTheChainStaysOpen'),
        noSearchWasMade: part('noSearchWasMade'),
        notInTheCoverageFile: part('notInTheCoverageFile'),
        /** The same entities by class of reason. The two groups sum to the entities at stop 6. */
        searchedByClass: classes(STOP6_CLASSES.searched),
        notSearchedByClass: classes(STOP6_CLASSES.notSearched),
      },
    };
  };
  const open = rows.filter((one) => one.stop === 6);
  const reasonRows = Object.entries(
    tally(open, (one) =>
      JSON.stringify([one.layer, one.stop6?.part, one.stop6?.reason, one.stop6?.country]),
    ),
  ).map(([key, count]) => {
    const [layer, part, reason, country] = JSON.parse(key) as [Layer, string, string, string];
    return { layer, part, reason, country, entities: count };
  });
  // Each party of a chain: the entity under watch, each company above it and the end.
  const onAChain = new Set(
    measure.result.chains.flatMap((chain) => [
      chain.entity,
      chain.end,
      ...chain.steps.map((step) => step.owned),
    ]),
  );
  const hiddenSteps = (chain: Chain): number =>
    chain.steps.filter((step) => step.sources.length === 0 && step.id.startsWith('hidden-')).length;
  const whereChainsEnd = {
    /** The denominator: the entities under watch. Each one has exactly one stop. */
    entitiesUnderWatch: rows.length,
    /** Entities of the set that the release of the chains does not hold: they show at stop 6. */
    entitiesOfTheSetThatTheReleaseDoesNotHold: rows.filter((one) => !typeOf.has(one.id)).length,
    all: stopTable(rows),
    byLayer: Object.fromEntries(
      LAYERS.map((layer) => [layer, stopTable(rows.filter((one) => one.layer === layer))]),
    ) as Record<Layer, ReturnType<typeof stopTable>>,
    entitiesAtStop2WithTheMarkState: rows.filter((one) => one.stop === 2 && one.marks === 'state')
      .length,
    entitiesAtStop3WithTheMarkOtherState: rows.filter(
      (one) => one.stop === 3 && one.marks === 'other state',
    ).length,
    /** The release does not say of which state the body is, so it can be a body of another state. */
    entitiesAtStop1WithAStateBodyOfNoStatedCountry: rows.filter(
      (one) =>
        one.stop === 1 &&
        (branchesOf.get(one.id) ?? []).some(
          (branch) => branch.stop === 1 && countriesOf(branch.chain.end).length === 0,
        ),
    ).length,
    branches: {
      total: branches.length,
      byStop: Object.fromEntries(
        ([1, 2, 3, 4, 5, 6] as const).map((stop) => [
          `stop${String(stop)}`,
          branches.filter((one) => one.stop === stop).length,
        ]),
      ),
      stops4and5ByRegister: tally(
        branches.filter((one) => one.stop === 4 || one.stop === 5),
        (one) => `stop${String(one.stop)} ${one.chain.register ?? ''}`,
      ),
      /** A branch that ends at an owner that the release does not name. */
      withAStepThatTheReleaseDoesNotName: measure.result.chains.filter(
        (chain) => hiddenSteps(chain) > 0,
      ).length,
    },
    stop6: {
      /** The denominator of each line below: the entities at stop 6. */
      entities: open.length,
      byReason: tally(open, (one) => `${one.stop6?.part ?? ''}: ${one.stop6?.reason ?? ''}`),
      byCountry: tally(open, (one) => one.stop6?.country ?? ''),
      rows: reasonRows,
    },
    coverageFile: {
      inTheRelease: extra.coverage !== null,
      rows: extra.coverage?.length ?? 0,
      rowsOfAnEntityUnderWatch: rows.filter((one) => coverageOf.has(one.id)).length,
      /** A row of an entity that is not at stop 6: its search ended the chain, or the row is old. */
      rowsOfAnEntityNotAtStop6: rows.filter((one) => one.stop !== 6 && coverageOf.has(one.id))
        .length,
    },
    release: {
      registerSearchesFile: extra.searches !== null,
      registerSearches: extra.searches?.length ?? 0,
      hiddenOwnersFile: extra.hiddenOwners !== null,
      /** Current ownership relations of the record that the release does not hold, by class. */
      hiddenOwners: tally(hidden, (row) => row['owner_class'] ?? ''),
      /** Of these, the relations that point to a party of a chain of an entity under watch. A
       * relation of the class "other party not public" is a step that these counts do not see. */
      hiddenOwnersOfAPartyOfAChain: tally(
        hidden.filter((row) => onAChain.has(row['owned_id'] ?? '')),
        (row) => row['owner_class'] ?? '',
      ),
    },
  };

  // (b) The holdings of the state: each current holding of a state body in a party of a chain.
  const holdings = steps
    .filter((step) => typeOf.get(step.owner) === STATE && onAChain.has(step.owned))
    .map((step) => {
      const codes = countriesOf(step.owner);
      const types = [...(shareTypes.get(step.id) ?? [])].sort();
      return {
        relation: step.id,
        stateBody: step.owner,
        owned: step.owned,
        state: codes.length === 0 ? 'not stated' : codes.includes(TARGET) ? TARGET : 'other state',
        sharePct: step.sharePct,
        shareDocumentDate: step.shareDocumentDate,
        shareDocumentTypes: types.join(' '),
        fromACompanyDisclosure: step.sharePct !== null && types.includes(DISCLOSURE),
      };
    });
  const reachState = rows.filter((one) => {
    const own = branchesOf.get(one.id) ?? [];
    return own.some((branch) => branch.stop === 1 || branch.mark !== '');
  });
  const stateHoldings = {
    /** The denominator of the holdings: each current holding of a state body in a party of a chain
     * of an entity under watch. */
    holdings: holdings.length,
    withAShare: holdings.filter((one) => one.sharePct !== null).length,
    withAShareFromACompanyDisclosure: holdings.filter((one) => one.fromACompanyDisclosure).length,
    ofAStateOtherThanRussia: holdings.filter((one) => one.state === 'other state').length,
    withNoStatedCountryOfTheStateBody: holdings.filter((one) => one.state === 'not stated').length,
    byDocumentTypesOfTheShare: tally(
      holdings.filter((one) => one.sharePct !== null),
      (one) => one.shareDocumentTypes,
    ),
    /** Of the entities under watch: those with a branch that reaches a state body or a company of
     * the state. */
    entitiesWithABranchThatReachesAState: reachState.length,
    entitiesUnderWatch: rows.length,
    rows: holdings,
  };

  // (c) The changes of owner or manager near the day of designation.
  const members = nodeMembers(files);
  const parties = [...new Set(watched.flatMap((one) => [one.id, ...(members.get(one.id) ?? [])]))];
  const holdersOf = new Map<
    string,
    {
      type: string;
      validFrom: string | null;
      validTo: string | null;
      oneParty: boolean;
      legalActsOnly: boolean;
    }[]
  >();
  for (const row of relations) {
    if (row['type'] !== 'owns' && row['type'] !== 'operates') continue;
    const types = [...(documentTypes.get(row['id'] ?? '') ?? [])];
    push(holdersOf, row['to_id'] ?? '', {
      type: row['type'],
      ...bounds(row),
      oneParty: (row['party_origin'] ?? '') !== '',
      legalActsOnly: types.length > 0 && types.every((one) => one === LEGAL_ACT),
    });
  }
  const changeRows = parties.map((party) => {
    const designationDay =
      (designationsOf.get(party) ?? [])
        .flatMap((one) => (one.day === null ? [] : [one.day]))
        .sort()[0] ?? null;
    const holders = holdersOf.get(party) ?? [];
    // Each change day, and whether each fact of that day comes from one party to the conflict.
    const changes = new Map<string, boolean>();
    const note = (at: string, oneParty: boolean): void => {
      changes.set(at, (changes.get(at) ?? true) && oneParty);
    };
    const first: string[] = [];
    for (const holder of holders) {
      if (holder.validTo !== null) note(holder.validTo, holder.oneParty);
      const start = holder.validFrom;
      if (start === null) continue;
      const earlier = holders.some(
        (other) =>
          other !== holder &&
          other.type === holder.type &&
          ((other.validFrom !== null && other.validFrom < start) ||
            (other.validTo !== null && other.validTo <= start)),
      );
      if (earlier) note(start, holder.oneParty);
      else first.push(start);
    }
    const gaps =
      designationDay === null
        ? []
        : [...changes].map(([at, oneParty]) => ({
            gap: daysBetween(designationDay, at),
            oneParty,
          }));
    return {
      party,
      designated: designationsOf.has(party),
      designationDay,
      holders: holders.length,
      datedHolders: holders.filter((one) => one.validFrom !== null || one.validTo !== null).length,
      gaps,
      firstGaps: designationDay === null ? [] : first.map((at) => daysBetween(designationDay, at)),
    };
  });
  const dated = changeRows.filter((one) => one.designationDay !== null);
  const withHolder = dated.filter((one) => one.holders > 0);
  const withDatedHolder = withHolder.filter((one) => one.datedHolders > 0);
  const partiesWith = (test: (gap: number) => boolean): number =>
    dated.filter((one) => one.gaps.some((change) => test(change.gap))).length;
  const windowOf = (days: number) => {
    const inside = (gap: number): boolean => Math.abs(gap) <= days;
    return {
      days,
      partiesWithAChangeBefore: partiesWith((gap) => gap < 0 && gap >= -days),
      partiesWithAChangeOnTheDesignationDay: partiesWith((gap) => gap === 0),
      partiesWithAChangeAfter: partiesWith((gap) => gap > 0 && gap <= days),
      partiesWithAChange: partiesWith(inside),
      /** Each change of the party in the window rests only on facts of one party to the conflict. */
      partiesWhoseChangesAllComeFromOnePartyToTheConflict: dated.filter((one) => {
        const own = one.gaps.filter((change) => inside(change.gap));
        return own.length > 0 && own.every((change) => change.oneParty);
      }).length,
      changes: dated.flatMap((one) => one.gaps.filter((change) => inside(change.gap))).length,
      partiesWithAFirstDatedHolder: dated.filter((one) => one.firstGaps.some(inside)).length,
    };
  };
  const { fromDaysBefore, toDaysBefore } = CHANGE_RULE.baseline;
  const allHolders = parties.flatMap((party) => holdersOf.get(party) ?? []);
  const datedHolders = allHolders.filter((one) => one.validFrom !== null || one.validTo !== null);
  const ownerChanges = {
    rule: CHANGE_RULE.rule,
    denominators: {
      parties: parties.length,
      withADesignation: changeRows.filter((one) => one.designated).length,
      /** The denominator of each count of a window. */
      withADatedDesignation: dated.length,
      ofTheseWithAHolderInTheRelease: withHolder.length,
      ofTheseWithADatedHolder: withDatedHolder.length,
    },
    windows: CHANGE_RULE.windowDays.map(windowOf),
    baseline: {
      fromDaysBefore,
      toDaysBefore,
      partiesWithAChange: partiesWith((gap) => gap <= -toDaysBefore && gap >= -fromDaysBefore),
    },
    holderRelations: {
      total: allHolders.length,
      dated: datedHolders.length,
      datedThatCiteLegalActsOnly: datedHolders.filter((one) => one.legalActsOnly).length,
      datedFromOnePartyToTheConflictOnly: datedHolders.filter((one) => one.oneParty).length,
    },
    rows: changeRows
      .filter((one) => one.gaps.length > 0 || one.firstGaps.length > 0)
      .map((one) => ({
        party: one.party,
        designationDay: one.designationDay,
        changeDaysFromTheDesignation: one.gaps.map((change) => change.gap).sort((a, b) => a - b),
        firstDatedHolderDaysFromTheDesignation: [...one.firstGaps].sort((a, b) => a - b),
      })),
  };

  // (d) The three ownership rules. A documented share is a share in percent with its document, on
  // a current relation.
  const documented = steps.filter((step) => step.sharePct !== null && step.shareSources.length > 0);
  const holdersUp = new Map<string, Step[]>();
  for (const step of documented) if (step.owner !== step.owned) push(holdersUp, step.owned, step);
  // The climb does not go above a designated holder, and a holder is not followed a second time.
  const reaches = (id: string, seen: ReadonlySet<string>): boolean =>
    (holdersUp.get(id) ?? []).some(
      (step) =>
        !seen.has(step.owner) &&
        (listed.any.has(step.owner) || reaches(step.owner, new Set([...seen, step.owner]))),
    );
  // One rule with one list. Shares are never multiplied: a company that the rule reaches counts as
  // a designated holder for that rule at the next step down.
  // shortcut: each path is walked with no memory, so a dense lattice of holders costs time; keep the
  // result of each company when a real release shows it.
  const ruleOf = (regime: Regime, list: ReadonlySet<string>) => {
    const apply = (id: string, seen: ReadonlySet<string>): RuleResult => {
      const counted = (holdersUp.get(id) ?? [])
        .filter(
          (step) =>
            !seen.has(step.owner) &&
            (list.has(step.owner) ||
              apply(step.owner, new Set([...seen, step.owner])) === 'applies'),
        )
        .map((step) => step.sharePct ?? 0);
      const sum = counted.reduce((total, one) => total + one, 0);
      if (regime !== 'uk') return sum >= 50 ? 'applies' : 'does_not_apply';
      if (counted.some((one) => one > 50)) return 'applies';
      // No source of the record shows a joint arrangement, so two holders are never added.
      return counted.length > 1 && sum > 50 ? 'joint_arrangement_not_shown' : 'does_not_apply';
    };
    return (id: string) => apply(id, new Set([id]));
  };
  const firstRun = Object.fromEntries(
    REGIMES.map((one) => [one, ruleOf(one, listed[one])]),
  ) as Record<Regime, (id: string) => RuleResult>;
  const secondRun = Object.fromEntries(
    REGIMES.map((one) => [one, ruleOf(one, listed.any)]),
  ) as Record<Regime, (id: string) => RuleResult>;
  // The mark of the United Kingdom is a result "does not apply" with its reason.
  const differ = (results: Record<Regime, RuleResult>): boolean =>
    new Set(REGIMES.map((one) => results[one] === 'applies')).size > 1;
  const tested = rows
    .filter((one) => reaches(one.id, new Set([one.id])))
    .map((one) => {
      const run = (rules: Record<Regime, (id: string) => RuleResult>) =>
        Object.fromEntries(REGIMES.map((regime) => [regime, rules[regime](one.id)])) as Record<
          Regime,
          RuleResult
        >;
      const first = run(firstRun);
      const second = run(secondRun);
      return {
        id: one.id,
        layer: one.layer,
        first,
        second,
        differsInTheFirstRun: differ(first),
        differsInTheSecondRun: differ(second),
      };
    });
  const scope = new Set([
    ...rows.map((one) => one.id),
    ...measure.result.chains.flatMap((chain) => chain.steps.map((step) => step.owner)),
  ]);
  const inScope = inForce.filter((one) => scope.has(one.party));
  const runCounts = (pick: (one: (typeof tested)[number]) => Record<Regime, RuleResult>) =>
    Object.fromEntries(
      REGIMES.map((regime) => [regime, tally(tested, (one) => pick(one)[regime])]),
    );
  const ownershipRules = {
    /** The denominator of the test: the entities under watch whose documented shares reach a
     * designated holder, through steps that each have a documented share. */
    entitiesTested: tested.length,
    entitiesUnderWatch: rows.length,
    /** Each current holding of the release with a share and its document. */
    documentedSharesInTheRelease: documented.length,
    /** Current ownership relations of the release that repeat the owner and the owned party of
     * another one. Each holding counts one time. */
    relationsThatRepeatAHolding: currentSteps - steps.length,
    firstRun: runCounts((one) => one.first),
    secondRun: runCounts((one) => one.second),
    withADifferentResultInTheFirstRun: tested.filter((one) => one.differsInTheFirstRun).length,
    withADifferentResultInTheSecondRun: tested.filter((one) => one.differsInTheSecondRun).length,
    /** The designations in force of the entities under watch and of each holder on a chain. */
    designationsInForce: {
      total: inScope.length,
      /** No identifier of a list entry: the designation counts in the second run only. */
      withNoRegime: inScope.filter((one) => one.regime === null).length,
      withNoStatus: inScope.filter((one) => one.status === null).length,
    },
    rows: tested,
  };

  // (e) The decision of the threshold.
  const different = ownershipRules.withADifferentResultInTheFirstRun;
  const reached = tested.length >= THRESHOLD.entities && different >= THRESHOLD.different;
  const threshold = {
    entitiesWithDocumentedSharesThatReachADesignatedHolder: tested.length,
    minimumEntities: THRESHOLD.entities,
    ofTheseWithADifferentResultFromTwoRegimes: different,
    minimumDifferent: THRESHOLD.different,
    reached,
    decision: reached
      ? 'The threshold is reached: the count of entities where the regimes give different results enters the text.'
      : 'The threshold is not reached: the limit is the result. Open sources publish shares too rarely to apply the test from outside.',
  };

  // (f) The hypothesis.
  const groupOf = (list: typeof rows) => {
    const all = list.filter((one) => one.regimes === 3).length;
    const two = list.filter((one) => one.regimes >= 2).length;
    return {
      entities: list.length,
      designatedByAllThreeRegimes: all,
      shareByAllThreeRegimes: share(all, list.length),
      designatedByTwoOrMoreRegimes: two,
      shareByTwoOrMoreRegimes: share(two, list.length),
    };
  };
  const resultOf = (withOwner: ReturnType<typeof groupOf>, withNone: ReturnType<typeof groupOf>) =>
    Math.min(withOwner.entities, withNone.entities) < HYPOTHESIS.minimumGroup
      ? ('not_testable' as const)
      : (withOwner.shareByAllThreeRegimes ?? 0) - (withNone.shareByAllThreeRegimes ?? 0) >
          HYPOTHESIS.marginPoints
        ? ('supported' as const)
        : ('not_supported' as const);
  const withOwner = rows.filter((one) => one.stop <= 3);
  const documentedOwner = groupOf(withOwner);
  const noOwnerDocumented = groupOf(rows.filter((one) => one.stop === 4 || one.stop === 5));
  const notFromLegalActsOnly = groupOf(withOwner.filter((one) => !one.legalActsOnly));
  const hypothesis = {
    ...HYPOTHESIS,
    documentedOwner,
    noOwnerDocumented,
    result: resultOf(documentedOwner, noOwnerDocumented),
    /** The second cut: without the entities whose ownership steps all cite legal acts only,
     * because a designation text is a source of the owner and of the designation. */
    secondCut: {
      documentedOwner: notFromLegalActsOnly,
      result: resultOf(notFromLegalActsOnly, noOwnerDocumented),
    },
    /** Stop 6 is in no group: it measures the search and not the entity. */
    notSearched: groupOf(open),
    entitiesUnderWatch: rows.length,
  };

  return {
    day,
    entities: rows,
    whereChainsEnd,
    stateHoldings,
    ownerChanges,
    ownershipRules,
    threshold,
    hypothesis,
    notes: [
      'Each count comes from the files of the release only. The record can hold more: a release holds a relation only when it holds its two ends and one public document of it.',
      'A natural person with no designation is not in a release. The file hidden-owners.csv gives the owned party of each such owner, so the chain ends at stop 3. A release with no such file shows these chains at stop 6.',
      'Stop 3 holds natural persons and bodies of another state only. The record does not show that a company on a stock exchange has no holder of 5% or more, so no company ends at stop 3.',
      'The record holds a share as a number. It holds no band of shares, so no result is "not decided".',
      'No source of the record shows a joint arrangement between two holders, so the rule of the United Kingdom never adds two holdings.',
      'The share test uses shares only. The EU and the United Kingdom also count control.',
      'The regime of a designation comes from the identifier of its list entry. A designation with no identifier counts in the second run only.',
      'The two groups of the hypothesis are not matched on the layer or on the country.',
      'The reasons of stop 6 come from chain-coverage.csv: a file of the research with its own date, and not a part of the record.',
    ],
  };
};

export type Part5 = ReturnType<typeof part5Counts>;
