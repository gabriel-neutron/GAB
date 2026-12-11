// The check of the status of each designation that the ownership test uses (#1571, spec #1568).
// Pure rules, with no database and no network.
//
// The record holds the status of a designation as two attributes of its `designated_by` relation
// (@gab/proposal/designation-status): the status, and the identifier of the entry in the official
// list. The check reads each official list file again and compares:
// - a designation `in_force` whose entry is not in the file changed after its last read;
// - a designation `removed` or `annulled` whose entry is in the file changed too.
// A list file shows that an entry is absent. It never shows why: the act of the authority or the
// decision of the court is the proof of `removed` or `annulled`, and a person reads it.
// No name decides a status. A designation with no entry identifier is listed, and it never counts
// as checked. A list file that the run did not read leaves its designations as not checked.

import {
  isDesignationStatus,
  listOfEntry,
  type DesignationStatus,
  type OfficialList,
} from '@gab/proposal/designation-status';

export interface Designation {
  /** The `designated_by` relation. */
  readonly relation: string;
  readonly party: string;
  readonly act: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** The value of the status as the record holds it, or null when it holds none. */
  readonly status: unknown;
  /** The identifier of the list entry as the record holds it, or null. */
  readonly entryId: unknown;
  /** The newest day of read of the documents of the status, or null. */
  readonly readOn: string | null;
}

/** One official list file: the identifier of each entry, and the day that the file gives. */
export interface ListFile {
  readonly entries: ReadonlySet<string>;
  readonly fileDay: string | null;
}

export type Lists = Readonly<Partial<Record<OfficialList, ListFile>>>;

/** - `changed`: the list file disagrees with the status of the record.
 * - `no_status`: the record holds no status for the designation.
 * - `unknown_status`: the status is not a word of the list.
 * - `interval`: the status and the interval of the relation disagree.
 * - `no_entry`: no entry identifier, so no list file can check the status.
 * - `list_not_read`: the run did not read the list file of the entry. */
export type FindingKind =
  'changed' | 'no_status' | 'unknown_status' | 'interval' | 'no_entry' | 'list_not_read';

export interface Finding {
  readonly kind: FindingKind;
  readonly relation: string;
  readonly party: string;
  readonly status: string | null;
  readonly entryId: string | null;
  readonly list: OfficialList | null;
  readonly readOn: string | null;
  readonly detail: string;
}

export interface Ownership {
  readonly owner: string;
  readonly owned: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** The parties whose designations the ownership test uses: each entity under watch, and each
 * holder that a chain of current ownership relations reaches. The climb does not go above a
 * designated holder, as the method of the report states. It starts above each entity under watch,
 * designated or not, so the scope is never smaller than the set that the test reads. */
export const scopeOf = (input: {
  readonly watched: readonly string[];
  readonly owns: readonly Ownership[];
  /** Each party that has a designation relation. */
  readonly designated: ReadonlySet<string>;
  readonly on: string;
}): Set<string> => {
  const ownersOf = new Map<string, string[]>();
  for (const one of input.owns) {
    const current =
      (one.validFrom === null || one.validFrom <= input.on) &&
      (one.validTo === null || one.validTo >= input.on);
    if (current) ownersOf.set(one.owned, [...(ownersOf.get(one.owned) ?? []), one.owner]);
  }
  const scope = new Set(input.watched);
  const climb = [...input.watched];
  for (let party = climb.pop(); party !== undefined; party = climb.pop())
    for (const owner of ownersOf.get(party) ?? []) {
      if (scope.has(owner)) continue;
      scope.add(owner);
      if (!input.designated.has(owner)) climb.push(owner);
    }
  return scope;
};

const ended = (status: DesignationStatus): boolean => status !== 'in_force';

/** The findings of one designation on one day. A designation with no finding agrees with the list
 * file of its entry. */
export const findingsOf = (
  one: Designation,
  lists: Lists,
  on: string,
  /** The authority listed the party again with the same identifier: a new relation holds it. */
  listedAgain = false,
): Finding[] => {
  const entryId = typeof one.entryId === 'string' ? one.entryId : null;
  const list = entryId === null ? null : listOfEntry(entryId);
  const finding = (kind: FindingKind, detail: string): Finding => ({
    kind,
    relation: one.relation,
    party: one.party,
    status:
      one.status === null
        ? null
        : typeof one.status === 'string'
          ? one.status
          : JSON.stringify(one.status),
    entryId,
    list,
    readOn: one.readOn,
    detail,
  });
  if (one.status === null) return [finding('no_status', 'the record holds no status')];
  if (!isDesignationStatus(one.status))
    return [finding('unknown_status', 'the status is not a word of the list')];

  const found: Finding[] = [];
  if (ended(one.status) && one.validTo === null)
    found.push(finding('interval', 'the designation ended, and the relation has no end date'));
  if (!ended(one.status) && one.validTo !== null && one.validTo < on)
    found.push(finding('interval', 'the designation is in force, and the relation ended'));

  const file = list === null ? undefined : lists[list];
  if (entryId === null || list === null)
    found.push(finding('no_entry', 'no entry identifier, so no list file checks the status'));
  else if (file === undefined)
    found.push(finding('list_not_read', 'the run did not read the list file of the entry'));
  else if (!ended(one.status) && !file.entries.has(entryId))
    found.push(finding('changed', 'the entry is not in the list file'));
  else if (ended(one.status) && file.entries.has(entryId) && !listedAgain)
    found.push(finding('changed', 'the entry is in the list file'));
  return found;
};

/** The check of each designation of the scope on one day. */
export const checkStatuses = (designations: readonly Designation[], lists: Lists, on: string) => {
  const entryOf = (one: Designation) => `${one.party} ${String(one.entryId)}`;
  const inForce = new Set(designations.filter((one) => one.status === 'in_force').map(entryOf));
  const findings = designations.flatMap((one) =>
    findingsOf(one, lists, on, inForce.has(entryOf(one))),
  );
  const count = (kind: FindingKind) => findings.filter((one) => one.kind === kind).length;
  const withStatus = (status: DesignationStatus) =>
    designations.filter((one) => one.status === status).length;
  const faulty = new Set(findings.map((one) => one.relation));
  const reads = designations.flatMap((one) => (one.readOn === null ? [] : [one.readOn])).sort();
  return {
    findings,
    // An entry with no identifier is a known limit of the lists, and it does not fail the run.
    failed: findings.some((one) => one.kind !== 'no_entry'),
    counts: {
      designations: designations.length,
      inForce: withStatus('in_force'),
      removed: withStatus('removed'),
      annulled: withStatus('annulled'),
      // A status agrees when the list file of its entry was read and no finding names it.
      agree: designations.filter((one) => !faulty.has(one.relation)).length,
      changed: count('changed'),
      noStatus: count('no_status'),
      unknownStatus: count('unknown_status'),
      interval: count('interval'),
      noEntry: count('no_entry'),
      listNotRead: count('list_not_read'),
      oldestRead: reads[0] ?? null,
      newestRead: reads.at(-1) ?? null,
    },
  };
};

const day = (year: string, month: string, date: string): string =>
  `${year}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`;

const entriesOf = (text: string, line: RegExp, file: string): Set<string> => {
  const entries = new Set([...text.matchAll(line)].map((match) => match[1] ?? ''));
  // A changed format must stop the run: an empty list would read each entry as gone.
  if (entries.size === 0) throw new Error(`The ${file} holds no entry that this check can read.`);
  return entries;
};

// shortcut: each parser reads the start of each line with a pattern and no CSV parser, because the
// identifier is in the first columns and a file holds up to 50 MB. Use a CSV parser if a list puts
// a quoted text with a line break before the identifier.

/** The OFAC SDN list (CSV): the ent_num is the first column. The file gives no day. */
export const sdnList = (text: string): ListFile => ({
  entries: entriesOf(text, /^(\d+),/gm, 'OFAC SDN list'),
  fileDay: null,
});

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The UK Sanctions List (CSV): a "Report Date" line, a header, then the date of the last update
 * and the Unique ID in the first two columns. */
export const ukList = (text: string): ListFile => {
  if (!/^Last Updated,Unique ID,/m.test(text.slice(0, 2000)))
    throw new Error('The UK Sanctions List has no header that this check can read.');
  const [, date = '', month = '', year = ''] =
    /^\uFEFF?Report Date:\s*(\d{1,2})-([A-Za-z]{3})-(\d{4})/.exec(text) ?? [];
  const index = MONTHS.indexOf(month.toLowerCase());
  return {
    entries: entriesOf(text, /^\d{2}\/\d{2}\/\d{4},([A-Z]{3}\d{4}),/gm, 'UK Sanctions List'),
    fileDay: index === -1 ? null : day(year, String(index + 1), date),
  };
};

/** The EU consolidated financial sanctions file (CSV 1.1): the day of the file, the logical id and
 * the EU reference number in the first three columns. */
export const euList = (text: string): ListFile => {
  if (!/^\uFEFF?fileGenerationDate;Entity_LogicalId;Entity_EU_ReferenceNumber;/.test(text))
    throw new Error('The EU sanctions file has no header that this check can read.');
  const [, date = '', month = '', year = ''] = /^(\d{2})\/(\d{2})\/(\d{4});/m.exec(text) ?? [];
  return {
    entries: entriesOf(text, /^[^;\n]*;[^;\n]*;(EU\.\d+(?:\.\d+)?);/gm, 'EU sanctions file'),
    fileDay: year === '' ? null : day(year, month, date),
  };
};
