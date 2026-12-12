// Counts the critical nodes of the report on a data release, read only.
//
// The count of the report is the result of this script on the release `data-2026-11-30.1`, the
// release that the report names. No database is necessary: the script downloads the release,
// checks its SHA-256 and reads entities.csv, relations.csv and claims.csv. Only the release counts:
// a node that the release does not hold is not in the count.
//
// The rule (Annex A.3 of the report states the same rule):
// - Node. A vessel goes to the node of its current manager, or failing that of its current owner.
//   A vessel with neither is a node of its own. Each other entity is a node, and an act or an event
//   is no node. A node meets a condition when one of its members meets it.
// - (a) Exposed to sanctions: a designation relation, or a holding of 50% or more by an entity
//   that has its own designation.
// - (b) Active in 2024-2026: a relation with a start or an end date in the period. The date is on
//   the relation row, or failing that a day that the release gives as a claim of the relation (its
//   own valid_from or valid_to), as the site reads it. A designation with no date takes the date of
//   its act (entry into force, adoption, or the OFAC action). An event with a date in the period
//   makes the place where it occurred active.
// - (c) Passes through a third country: the country of registration, the country, any flag that
//   the release gives (a flag has no date), or one of these of a direct counterparty, is a country
//   other than Russia that is not in COALITION. A counterparty is the other end of a relation that
//   is not a legal act, a subordination or a relation of unknown type. An address or a name gives
//   no country.
// - Critical: (a), (b) and (c). On an official source: each condition rests on at least one fact
//   whose claim cites a document of ADMIRALTY letter A (for a counterparty, the relation and the
//   country both; for a date taken from an act, an event or a claim of the relation, the relation
//   and the date both).
// - Layer (derived by this script, no field of the release): Finance when a member is a bank; Pay
//   when a member is a vessel, a port or an energy facility, trades oil, or owns or operates such an
//   asset; Fight for each other node.
// Run: `pnpm critical:replay` (or `node tools/critical-nodes-replay.ts <folder of a release>`).

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { argv } from 'node:process';
import { fileURLToPath } from 'node:url';

import { isDay } from '@gab/proposal/day';
import { readCsv } from '@gab/release/csv';
import { partyOrigin } from '@gab/release/party-origin';

import { fetchDataRelease } from './data-release.ts';

/** The release that the report names, and the SHA-256 of its release.tar.gz. The site pins its own
 * release in tools/data-release.ts; this pin stays on the release of the report when the site
 * moves to a newer one. */
export const REPORT_RELEASE = {
  tag: 'data-2026-11-30.1',
  sha256: 'b0a3704c39cb00c5e787fd108a6849962bddffcad3fa2aa74f176c712c081dd9',
} as const;

/** A country that applies the sanctions of the coalition (the EU, the United States, the United
 * Kingdom and their allies). The report names no list, so this list is the choice of this script.
 * Russia is not a third country: it is the target of the sanctions. */
export const COALITION = new Set(
  `AL AT AU BE BG CA CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT JP KR LI LT LU LV MD ME MK MT
  NL NO NZ PL PT RO SE SI SK UA US`.split(/\s+/),
);
const TARGET = 'RU';

const FROM = '2024-01-01';
const TO = '2026-12-31';

/** The attributes that give the country of an entity. An address or a name does not count. A
 * vessel holds its current flag in `flag` and its former flags in `flag_history`. */
const COUNTRY_ATTRIBUTES = new Set([
  'registration_jurisdiction',
  'country',
  'flag',
  'flag_history',
]);

/** The relations that do not make a counterparty: a legal act, a structure of the state, or a
 * relation with no stated type. */
const NOT_A_COUNTERPARTY = new Set([
  'designated_by',
  'restricted_by',
  'exempted_by',
  'subordinate_to',
  'unknown',
]);

/** The relations of a node that put it in the pay layer: energy assets and their trade. */
const PAY_RELATIONS = new Set([
  'crude_flows_to',
  'products_flow_to',
  'sells_products_to',
  'supplies_crude_to',
  'loads_at',
  'discharges_at',
  'berthed_at',
  'sts_with',
  'charters',
]);

// The names of a country in the release that Intl.DisplayNames does not give.
const COUNTRY_ALIASES: Record<string, string> = {
  'hong kong': 'HK',
  'people’s republic of china': 'CN',
  "people's republic of china": 'CN',
  turkey: 'TR',
  türkiye: 'TR',
  'antigua and barbuda': 'AG',
  'kyrgyz republic': 'KG',
  gambia: 'GM',
  'united states of america': 'US',
  'u.a.e.': 'AE',
  'st vincent': 'VC',
  russian: 'RU',
  'us-de': 'US',
};

/** The current ISO code of a region code: a deprecated code (SU, UK, DD, YU, ...) gives the code
 * that replaced it. */
const currentCode = (code: string): string => new Intl.Locale(`und-${code}`).region ?? code;

// The English name of each current code. A deprecated code has the name of the code that replaced
// it (SU is "Russia"), so it is not in the table: else it can replace the current code.
const DISPLAY = new Intl.DisplayNames(['en'], { type: 'region' });
const NAMES = new Map<string, string>();
for (let first = 65; first <= 90; first += 1)
  for (let second = 65; second <= 90; second += 1) {
    const code = String.fromCharCode(first, second);
    const name = DISPLAY.of(code);
    if (name !== undefined && name !== code && currentCode(code) === code)
      NAMES.set(name.toLowerCase(), code);
  }

/** The values of one claim: a value can be a JSON list of strings. A list that does not parse
 * stops the run, so no value is lost with no trace. */
export const valuesOf = (value: string): string[] => {
  if (!value.startsWith('[')) return [value];
  const list: unknown = JSON.parse(value);
  if (!Array.isArray(list) || !list.every((one) => typeof one === 'string'))
    throw new Error(`The claim value ${value} is not a list of strings.`);
  return list;
};

/** The ISO codes of one value of a country attribute, or none. An address or a name that is not
 * a country name gives none. */
export const countryCodes = (value: string): string[] =>
  valuesOf(value).flatMap((one) => {
    if (/^[A-Z]{2}$/.test(one)) return [currentCode(one)];
    const name = one
      .trim()
      .toLowerCase()
      .replace(/^(the|kingdom of|(democratic )?(socialist )?republic of)\s+/, '');
    const code = COUNTRY_ALIASES[name] ?? NAMES.get(name);
    return code === undefined ? [] : [code];
  });

/** The lower-case names that countryCodes reads as this ISO code. */
export const countryNames = (code: string): string[] => [
  ...[...NAMES].filter(([, one]) => one === code).map(([name]) => name),
  ...Object.entries(COUNTRY_ALIASES)
    .filter(([, one]) => one === code)
    .map(([name]) => name),
];

type Row = Readonly<Record<string, string>>;

/** The rows of a release CSV file. The comment lines of its head are not rows. */
export const releaseRows = (text: string): Row[] => {
  const records = readCsv(text)
    .map((one) => one.fields)
    .filter((fields) => !(fields[0] ?? '').replace('﻿', '').startsWith('#'));
  const [head = [], ...body] = records;
  return body.map((fields) => Object.fromEntries(head.map((name, at) => [name, fields[at] ?? ''])));
};

export interface ReleaseFiles {
  readonly entities: readonly Row[];
  readonly relations: readonly Row[];
  readonly claims: readonly Row[];
}

export type Layer = 'Pay' | 'Finance' | 'Fight';

export interface NodeResult {
  readonly id: string;
  readonly layer: Layer;
  readonly a: boolean;
  readonly b: boolean;
  readonly c: boolean;
  /** Each condition rests on at least one fact that a document of ADMIRALTY letter A supports. */
  readonly official: boolean;
  /** Each condition that rests on at least one strong fact (letter A unless the caller names
   * another test of a claim row). */
  readonly supported: { readonly a: boolean; readonly b: boolean; readonly c: boolean };
}

/** The test of a claim row that makes its fact strong. The default: a document of letter A. */
export type Strong = (claim: Row) => boolean;
const letterA: Strong = (claim) => claim['nato_letter'] === 'A';

const inPeriod = (day: string) => day !== '' && day >= FROM && day <= TO;

/** The date of an act from its attributes: entry into force, adoption, or the OFAC action. */
export const ACT_DATES = ['entry_into_force', 'adopted_on', 'ofac_action_id'];

/** The days of one date value: an ISO day, or the YYYYMMDD head of an OFAC action id. */
export const daysOf = (value: string): string[] =>
  valuesOf(value).map((one) => {
    const compact = /^(\d{4})(\d{2})(\d{2})/.exec(one);
    return compact === null ? one : `${compact[1]}-${compact[2]}-${compact[3]}`;
  });

const share = (text: string) => {
  const found = /([\d.]+)\s*%/.exec(text);
  return found === null ? 0 : Number(found[1]);
};

/** One bound of a relation, and whether a document of letter A supports the day itself. A day on
 * the relation row belongs to the relation, so the claim of the relation decides. */
interface Bound {
  readonly day: string;
  readonly official: boolean;
}

/** The days that the release gives as claims of a relation, by claim id (`<relation id>/valid_from`
 * or `<relation id>/valid_to`). A later act can give a day that the relation row does not hold. A
 * value that is not a day is no date of the relation. */
export const claimedDays = (
  claims: readonly Row[],
  strong: Strong = letterA,
): Map<string, Bound> => {
  const found = new Map<string, Bound>();
  for (const claim of claims) {
    const id = claim['claim_id'] ?? '';
    const name = claim['attribute'] ?? '';
    const value = claim['value'] ?? '';
    if (claim['subject_kind'] !== 'relation' || !id.endsWith(`/${name}`)) continue;
    if ((name !== 'valid_from' && name !== 'valid_to') || !isDay(value)) continue;
    // A claim has one row for each cited passage, and one passage of letter A is enough.
    const official = (found.get(id)?.official ?? false) || strong(claim);
    found.set(id, { day: value, official });
  }
  return found;
};

/** The start and the end of a relation: the day of the row, or failing that the claimed day. */
const boundsOf = (relation: Row, days: ReadonlyMap<string, Bound>): [Bound, Bound] => {
  const bound = (name: 'valid_from' | 'valid_to'): Bound => {
    const own = relation[name] ?? '';
    if (own !== '') return { day: own, official: true };
    return days.get(`${relation['id'] ?? ''}/${name}`) ?? { day: '', official: false };
  };
  return [bound('valid_from'), bound('valid_to')];
};

/** The members of each node: a vessel goes to its current manager, or failing that to its current
 * owner, and each other entity is a node of its own. An act or an event is no member. */
export const nodeMembers = ({
  entities,
  relations,
  claims,
}: ReleaseFiles): Map<string, string[]> => {
  const days = claimedDays(claims);
  const type = new Map(entities.map((one) => [one['id'] ?? '', one['type'] ?? '']));
  const pick = (kind: string) => {
    const found = new Map<string, string>();
    for (const one of relations)
      if (
        one['type'] === kind &&
        type.get(one['to_id'] ?? '') === 'vessel' &&
        boundsOf(one, days)[1].day === ''
      ) {
        const vessel = one['to_id'] ?? '';
        const holder = one['from_id'] ?? '';
        if (!found.has(vessel) || holder < (found.get(vessel) ?? '')) found.set(vessel, holder);
      }
    return found;
  };
  const manager = pick('operates');
  const owner = pick('owns');
  const nodeOf = (id: string) => manager.get(id) ?? owner.get(id) ?? id;

  const members = new Map<string, string[]>();
  for (const { id = '', type: kind = '' } of entities) {
    if (kind === 'legal_act' || kind === 'event') continue;
    const node = nodeOf(id);
    members.set(node, [...(members.get(node) ?? []), id]);
  }

  return members;
};

/** Applies the rule of the head comment to the files of one release. */
export const replay = (
  { entities, relations, claims }: ReleaseFiles,
  strong: Strong = letterA,
): NodeResult[] => {
  const type = new Map(entities.map((one) => [one['id'] ?? '', one['type'] ?? '']));

  // The attributes of each entity, and the facts that a document of letter A supports.
  const attributes = new Map<string, Map<string, string>>();
  const countries = new Map<string, { code: string; official: boolean }[]>();
  const officialRelation = new Set<string>();
  const officialAttribute = new Set<string>();
  for (const claim of claims) {
    const subject = claim['subject_id'] ?? '';
    const official = strong(claim);
    if (claim['claim_kind'] === 'relation') {
      if (official)
        officialRelation.add(
          `${subject} ${claim['relation_type'] ?? ''} ${claim['object_id'] ?? ''}`,
        );
      continue;
    }
    const name = claim['attribute'] ?? '';
    const value = claim['value'] ?? '';
    // The official flag belongs to one value, so a value with no document of letter A stays so.
    if (official) officialAttribute.add(`${subject} ${name} ${value}`);
    const own = attributes.get(subject) ?? new Map<string, string>();
    if (!own.has(name) && value !== '' && value !== '[]') own.set(name, value);
    attributes.set(subject, own);
    if (COUNTRY_ATTRIBUTES.has(name)) {
      const list = countries.get(subject) ?? [];
      for (const code of countryCodes(value)) list.push({ code, official });
      countries.set(subject, list);
    }
  }
  const officialOf = (relation: Row) =>
    officialRelation.has(
      `${relation['from_id'] ?? ''} ${relation['type'] ?? ''} ${relation['to_id'] ?? ''}`,
    );

  const members = nodeMembers({ entities, relations, claims });
  const days = claimedDays(claims, strong);

  // The facts of each member for the three conditions: a value is "official" when a document of
  // letter A supports it.
  const designated = new Map<string, boolean>();
  const active = new Map<string, boolean>();
  const third = new Map<string, boolean>();
  const mark = (into: Map<string, boolean>, id: string, official: boolean) =>
    into.set(id, (into.get(id) ?? false) || official);
  const isThird = (code: string) => code !== TARGET && !COALITION.has(code);

  for (const [id, list] of countries)
    for (const { code, official } of list) if (isThird(code)) mark(third, id, official);

  for (const relation of relations) {
    const from = relation['from_id'] ?? '';
    const to = relation['to_id'] ?? '';
    const kind = relation['type'] ?? '';
    const official = officialOf(relation);
    if (kind === 'designated_by') mark(designated, from, official);
    const bounds = boundsOf(relation, days);
    let dated = bounds.some((one) => inPeriod(one.day));
    let datedOfficially = official && bounds.some((one) => inPeriod(one.day) && one.official);
    if (kind === 'designated_by' && bounds.every((one) => one.day === '')) {
      // The first date attribute that the act has, in the order of ACT_DATES.
      const act = attributes.get(to);
      const name = ACT_DATES.find((one) => act?.has(one) === true);
      dated = name !== undefined && daysOf(act?.get(name) ?? '').some(inPeriod);
      datedOfficially =
        official && officialAttribute.has(`${to} ${name ?? ''} ${act?.get(name ?? '') ?? ''}`);
    }
    if (dated) {
      mark(active, from, datedOfficially);
      if (type.get(to) !== 'legal_act') mark(active, to, datedOfficially);
    }
    if (!NOT_A_COUNTERPARTY.has(kind))
      for (const [self, other] of [
        [from, to],
        [to, from],
      ] as const)
        for (const { code, official: sure } of countries.get(other) ?? [])
          if (isThird(code)) mark(third, self, official && sure);
  }
  // A holding of 50% or more by an entity that has its own designation: one step, so the order of
  // the rows does not change the result.
  const ownDesignation = new Map(designated);
  for (const relation of relations) {
    const holder = ownDesignation.get(relation['from_id'] ?? '');
    if (relation['type'] === 'owns' && share(relation['share'] ?? '') >= 50 && holder !== undefined)
      mark(designated, relation['to_id'] ?? '', holder && officialOf(relation));
  }
  // An event dated in the period makes the place where it occurred active.
  for (const relation of relations)
    if (relation['type'] === 'occurred_at') {
      const event = relation['from_id'] ?? '';
      const day = attributes.get(event)?.get('occurred_on') ?? '';
      if (daysOf(day).some(inPeriod))
        mark(
          active,
          relation['to_id'] ?? '',
          officialOf(relation) && officialAttribute.has(`${event} occurred_on ${day}`),
        );
    }

  const payMember = new Set<string>();
  for (const { id = '', type: kind = '' } of entities)
    if (
      kind === 'vessel' ||
      kind === 'port' ||
      (kind === 'facility' && attributes.get(id)?.has('asset_kind') === true)
    )
      payMember.add(id);
  for (const relation of relations) {
    const kind = relation['type'] ?? '';
    const to = relation['to_id'] ?? '';
    if (PAY_RELATIONS.has(kind)) payMember.add(relation['from_id'] ?? '');
    if ((kind === 'owns' || kind === 'operates') && payMember.has(to) && type.get(to) !== 'company')
      payMember.add(relation['from_id'] ?? '');
  }

  return [...members].map(([id, list]) => {
    const any = (from: Map<string, boolean>) => list.some((one) => from.has(one));
    const sure = (from: Map<string, boolean>) => list.some((one) => from.get(one) === true);
    const layer: Layer = list.some((one) => type.get(one) === 'bank')
      ? 'Finance'
      : list.some((one) => payMember.has(one))
        ? 'Pay'
        : 'Fight';
    return {
      id,
      layer,
      a: any(designated),
      b: any(active),
      c: any(third),
      official: sure(designated) && sure(active) && sure(third),
      supported: { a: sure(designated), b: sure(active), c: sure(third) },
    };
  });
};

export interface Count {
  readonly critical: number;
  readonly official: number;
  readonly byLayer: Readonly<Record<Layer, number>>;
}

/** The critical nodes (all three conditions) and those on an official source, by layer. */
export const count = (nodes: readonly NodeResult[]): Count => {
  const critical = nodes.filter((one) => one.a && one.b && one.c);
  const byLayer = { Pay: 0, Finance: 0, Fight: 0 };
  for (const one of critical) byLayer[one.layer] += 1;
  return {
    critical: critical.length,
    official: critical.filter((one) => one.official).length,
    byLayer,
  };
};

/** What the critical nodes owe to facts of a party to the conflict (@gab/release/party-origin):
 * a fact whose each cited document a state body of one party publishes.
 * - `condition`: the critical nodes with a condition that no other fact supports, by condition.
 *   A fact of another publisher counts as support, whatever its letter. The members stay the
 *   members of the full replay.
 * - `members`: the critical nodes with a member that joins them only through such a fact (a
 *   manager or an owner of a vessel). */
export const partyOnly = (files: ReleaseFiles) => {
  const addresses = new Map<string, string[]>();
  for (const claim of files.claims) {
    const id = claim['claim_id'] ?? '';
    addresses.set(id, [...(addresses.get(id) ?? []), claim['document_address'] ?? '']);
  }
  const party = new Set(
    [...addresses].filter(([, list]) => partyOrigin(list) !== '').map(([id]) => id),
  );
  const critical = replay(files).filter((one) => one.a && one.b && one.c);
  const other = new Map(
    replay(files, (claim) => !party.has(claim['claim_id'] ?? '')).map((one) => [
      one.id,
      one.supported,
    ]),
  );
  const byCondition = { a: 0, b: 0, c: 0 };
  const condition = critical.filter((one) => {
    const supported = other.get(one.id) ?? { a: false, b: false, c: false };
    for (const key of ['a', 'b', 'c'] as const) if (!supported[key]) byCondition[key] += 1;
    return !(supported.a && supported.b && supported.c);
  });

  const nodeOf = new Map<string, string>();
  for (const [node, list] of nodeMembers(files)) for (const one of list) nodeOf.set(one, node);
  // A date that only a party gives (the end of a manager) is a party fact too.
  const without = nodeMembers({
    ...files,
    relations: files.relations.filter((one) => !party.has(one['id'] ?? '')),
    claims: files.claims.filter((one) => !party.has(one['claim_id'] ?? '')),
  });
  const joined = new Set<string>();
  for (const [node, list] of without)
    for (const one of list) if (nodeOf.get(one) !== node) joined.add(nodeOf.get(one) ?? '');

  return {
    facts: party.size,
    condition: { ...count(condition), byCondition },
    members: count(critical.filter((one) => joined.has(one.id))),
  };
};

/** Reads the three files of a release folder. */
export const readRelease = (folder: string): ReleaseFiles => {
  const read = (name: string) => releaseRows(readFileSync(join(folder, name), 'utf8'));
  return {
    entities: read('entities.csv'),
    relations: read('relations.csv'),
    claims: read('claims.csv'),
  };
};

/** The folder of the release of the report, downloaded once and checked. */
export const reportRelease = () =>
  fetchDataRelease(
    resolve(fileURLToPath(new URL('..', import.meta.url))),
    REPORT_RELEASE.tag,
    REPORT_RELEASE.sha256,
  );

if (argv[1] === fileURLToPath(import.meta.url)) {
  const folder = argv[2] ?? (await reportRelease());
  const files = readRelease(folder);
  console.log(JSON.stringify({ ...count(replay(files)), party: partyOnly(files) }, null, 2));
}
