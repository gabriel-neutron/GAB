import { expect, test } from 'vitest';

import type { ReleaseFiles } from './critical-nodes-replay.ts';
import { part5Counts, stop6Class, STOP6_CLASSES, watchedOf } from './part5-counts-rules.ts';
import { filesOf, reportDataOf, summaryOf } from './part5-counts.ts';

type Row = Record<string, string>;

const DAY = '2026-12-11';
const RELEASES = { releaseOfTheSet: 'the set', releaseOfTheChains: 'the chains' };
const WATCHED = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10'];

const entities: Row[] = [];
const relations: Row[] = [];
const claims: Row[] = [];

const entity = (id: string, type = 'company', country = ''): void => {
  entities.push({ id, type });
  if (country !== '')
    claims.push({
      claim_id: `${id}/country`,
      claim_kind: 'attribute',
      subject_kind: 'entity',
      subject_id: id,
      attribute: 'country',
      value: country,
    });
};
const value = (relation: string, attribute: string, text: string, type = 'other'): void => {
  claims.push({
    claim_id: `${relation}/${attribute}`,
    claim_kind: 'attribute',
    subject_kind: 'relation',
    subject_id: relation,
    attribute,
    value: text,
    document_id: 'doc_a',
    document_read_on: '2026-12-01',
    document_type: type,
  });
};
const relation = (
  type: string,
  from: string,
  to: string,
  more: Row = {},
  cited = 'other',
): string => {
  const id = `${from}>${type}>${to}`;
  relations.push({
    id,
    type,
    from_id: from,
    to_id: to,
    valid_from: '',
    valid_to: '',
    document_ids: 'doc_a',
    share: '',
    party_origin: '',
    ...more,
  });
  claims.push({
    claim_id: id,
    claim_kind: 'relation',
    subject_kind: 'entity',
    document_type: cited,
  });
  return id;
};
/** A designation in force, with the entry of each list that names the party. */
const designate = (party: string, entries: readonly string[], day = ''): void => {
  for (const entry of entries) {
    const act = entry.startsWith('EU') ? 'act_eu' : entry.startsWith('RUS') ? 'act_uk' : 'act_us';
    const id = relation('designated_by', party, act, { valid_from: day }, 'legal_act');
    value(id, 'list_entry_id', entry);
    value(id, 'designation_status', 'in_force');
  }
};
const owns = (owner: string, owned: string, share = '', type = 'other'): void => {
  const id = relation('owns', owner, owned);
  if (share !== '') value(id, 'share_pct', share, type);
};

for (const act of ['act_us', 'act_eu', 'act_uk']) entity(act, 'legal_act');
// Each entity under watch has a designation dated in the period and a third country.
for (const id of WATCHED) {
  entity(id, id === 'w9' ? 'bank' : 'company', 'AE');
  designate(id, ['1000'], '2025-01-10');
}
entity('state', 'state_body', 'RU');
entity('other_state', 'state_body', 'KG');
for (const id of ['holder', 'second_holder', 'state_company', 'manager', 'new_manager']) entity(id);
designate('holder', ['2000', 'EU.1.1']);
designate('second_holder', ['3000', 'EU.2.2', 'RUS0001']);
designate('state_company', ['4000']);

owns('holder', 'w1', '60');
owns('holder', 'w2', '30');
owns('second_holder', 'w2', '30');
owns('other_state', 'w8');
owns('state', 'w9', '75', 'company_publication');
owns('state_company', 'w10');
owns('state', 'state_company', '80');
relation('operates', 'manager', 'w7', { valid_to: '2025-03-01', party_origin: 'UA' });
relation('operates', 'new_manager', 'w7', { valid_from: '2025-03-01', party_origin: 'UA' });

const files: ReleaseFiles = { entities, relations, claims };
const counts = part5Counts(
  files,
  {
    searches: [
      {
        entity_id: 'w3',
        case: 'not_published',
        register: 'other',
        searched_on: '2026-12-11',
        recorded_at: '2026-12-11T10:00:00Z',
      },
    ],
    coverage: [
      { entity_id: 'w3', country: 'Marshall Islands', searched: 'yes', result: 'stop4_recorded' },
      { entity_id: 'w5', country: 'Hong Kong', searched: 'yes', reason: 'payment_or_sign_in' },
      { entity_id: 'w6', country: 'United Arab Emirates', searched: 'no', reason: 'captcha' },
    ],
    hiddenOwners: [
      { owned_id: 'w4', owner_class: 'natural_person_with_no_designation' },
      { owned_id: 'w5', owner_class: 'other_party_not_public' },
    ],
  },
  DAY,
);

test('each entity under watch has one stop, and stop 6 is a class of its own in three parts', () => {
  expect(counts.entities.map((one) => [one.id, one.stop, one.marks])).toStrictEqual([
    ['w1', 2, ''],
    ['w2', 2, ''],
    ['w3', 4, ''],
    ['w4', 3, ''],
    ['w5', 6, ''],
    ['w6', 6, ''],
    ['w7', 6, ''],
    ['w8', 3, 'other state'],
    ['w9', 1, ''],
    ['w10', 2, 'state'],
  ]);
  expect(counts.whereChainsEnd.all).toMatchObject({
    entities: 10,
    stop1: 1,
    stop2: 3,
    stop3: 2,
    stop4: 1,
    stop5: 0,
    stop6: {
      entities: 3,
      searchedTheChainStaysOpen: 1,
      noSearchWasMade: 1,
      notInTheCoverageFile: 1,
    },
  });
  expect(counts.whereChainsEnd.byLayer.Finance).toMatchObject({ entities: 1, stop1: 1 });
  expect(counts.whereChainsEnd.byLayer.Fight.entities).toBe(9);
  expect(counts.whereChainsEnd.stop6.byReason).toStrictEqual({
    'noSearchWasMade: captcha': 1,
    'notInTheCoverageFile: ': 1,
    'searchedTheChainStaysOpen: payment_or_sign_in': 1,
  });
  expect(counts.whereChainsEnd.coverageFile.rowsOfAnEntityNotAtStop6).toBe(1);
  expect(counts.whereChainsEnd.release).toMatchObject({
    hiddenOwners: { natural_person_with_no_designation: 1, other_party_not_public: 1 },
    hiddenOwnersOfAPartyOfAChain: {
      natural_person_with_no_designation: 1,
      other_party_not_public: 1,
    },
  });
});

test('a release with no file of the ownership test shows a hidden owner and a search at stop 6', () => {
  const bare = part5Counts(files, { searches: null, coverage: null, hiddenOwners: null }, DAY);
  expect(bare.whereChainsEnd.all).toMatchObject({ stop3: 1, stop4: 0 });
  expect(bare.whereChainsEnd.all.stop6).toMatchObject({ entities: 5, notInTheCoverageFile: 5 });
});

test('the holdings of the state say which share comes from a company disclosure', () => {
  expect(counts.stateHoldings).toMatchObject({
    holdings: 3,
    withAShare: 2,
    withAShareFromACompanyDisclosure: 1,
    ofAStateOtherThanRussia: 1,
    entitiesWithABranchThatReachesAState: 3,
  });
});

test('a change of manager near the designation day is counted with its denominators', () => {
  expect(counts.ownerChanges.denominators).toStrictEqual({
    parties: 10,
    withADesignation: 10,
    withADatedDesignation: 10,
    ofTheseWithAHolderInTheRelease: 6,
    ofTheseWithADatedHolder: 1,
  });
  // The end of one manager and the start of the next one on the same day are one change.
  expect(counts.ownerChanges.windows[0]).toStrictEqual({
    days: 365,
    partiesWithAChangeBefore: 0,
    partiesWithAChangeOnTheDesignationDay: 0,
    partiesWithAChangeAfter: 1,
    partiesWithAChange: 1,
    partiesWhoseChangesAllComeFromOnePartyToTheConflict: 1,
    changes: 1,
    partiesWithAFirstDatedHolder: 0,
  });
  expect(counts.ownerChanges.rows).toStrictEqual([
    {
      party: 'w7',
      designationDay: '2025-01-10',
      changeDaysFromTheDesignation: [50],
      firstDatedHolderDaysFromTheDesignation: [],
    },
  ]);
  expect(counts.ownerChanges.baseline.partiesWithAChange).toBe(0);
});

test('the three rules run with the list of each regime, then with the three lists', () => {
  expect(counts.ownershipRules.rows).toStrictEqual([
    {
      id: 'w1',
      layer: 'Fight',
      // The one holder is on the lists of the United States and of the EU only.
      first: { us: 'applies', eu: 'applies', uk: 'does_not_apply' },
      second: { us: 'applies', eu: 'applies', uk: 'applies' },
      differsInTheFirstRun: true,
      differsInTheSecondRun: false,
    },
    {
      id: 'w2',
      layer: 'Fight',
      first: { us: 'applies', eu: 'applies', uk: 'does_not_apply' },
      // Two holders of 30% each: the United Kingdom does not add them.
      second: { us: 'applies', eu: 'applies', uk: 'joint_arrangement_not_shown' },
      differsInTheFirstRun: true,
      differsInTheSecondRun: true,
    },
  ]);
  expect(counts.threshold).toMatchObject({
    entitiesWithDocumentedSharesThatReachADesignatedHolder: 2,
    ofTheseWithADifferentResultFromTwoRegimes: 2,
    reached: false,
  });
});

test('the hypothesis is not testable when a group has fewer than 30 entities', () => {
  expect(counts.hypothesis.documentedOwner.entities).toBe(6);
  expect(counts.hypothesis.noOwnerDocumented.entities).toBe(1);
  expect(counts.hypothesis.notSearched.entities).toBe(3);
  expect(counts.hypothesis.result).toBe('not_testable');
});

test('each file of the report has its denominator, and the summary holds no row of an entity', () => {
  const written = filesOf(counts);
  expect(written['where-chains-end.csv']).toContain('"All";"stop6";"noSearchWasMade";"1";"10"');
  expect(written['decisions.csv']).toContain('"threshold: reached";"false"');
  expect(written['entities.csv']?.split('\n')).toHaveLength(12);
  const summary = JSON.stringify(summaryOf(counts, RELEASES));
  expect(summary).not.toContain('"rows"');
  expect(summary).toContain('"entitiesUnderWatch":10');
  expect(summary).toContain('"releaseOfTheSet":"the set","releaseOfTheChains":"the chains"');
});

test('the set of one release and the chains of another: the denominator is the set', () => {
  // The set is older than the chains: it holds w1 to w3 only, and w3 in another layer.
  const set = [
    { id: 'w1', layer: 'Fight' as const },
    { id: 'w2', layer: 'Fight' as const },
    { id: 'w3', layer: 'Pay' as const },
    { id: 'gone', layer: 'Pay' as const },
  ];
  const older = part5Counts(
    files,
    { searches: null, coverage: null, hiddenOwners: null },
    DAY,
    set,
  );
  expect(older.whereChainsEnd.entitiesUnderWatch).toBe(4);
  expect(older.whereChainsEnd.byLayer.Pay.entities).toBe(2);
  expect(older.whereChainsEnd.all).toMatchObject({ entities: 4, stop2: 2 });
  expect(older.whereChainsEnd.entitiesOfTheSetThatTheReleaseDoesNotHold).toBe(1);
  expect(older.hypothesis.entitiesUnderWatch).toBe(4);
  // With no set, the set is the entities under watch of the release of the chains.
  expect(watchedOf(files).map((one) => one.id)).toStrictEqual(WATCHED);
});

test('each reason of stop 6 has one class, and a search is never a class of no search', () => {
  const classOf = (part: string, reason: string, type = 'company', hasStep = false) =>
    stop6Class({ part, reason, type, hasStep });
  const searched: readonly string[] = STOP6_CLASSES.searched;
  expect(classOf('searchedTheChainStaysOpen', 'payment_or_sign_in')).toBe(
    'searched_shareholders_need_a_fee_or_a_sign_in',
  );
  expect(searched).toContain(classOf('searchedTheChainStaysOpen', 'a new reason'));
  for (const [reason, name] of [
    ['payment_or_sign_in', 'register_needs_a_fee_or_a_sign_in'],
    ['captcha', 'register_refused_the_tool'],
    ['other: bot filter of a register; the sign-in was not observed', 'register_refused_the_tool'],
    ['tool_fault', 'register_did_not_answer'],
    ['country_unknown', 'register_or_country_unknown'],
    ['other: register of the emirate or the free zone unknown', 'register_or_country_unknown'],
    ['country_below_floor', 'country_below_the_floor'],
    ['no_identifier', 'no_identifier'],
    ['other: no record by name, no number in the record', 'no_identifier'],
    ['other: no company in the open-data list for the number', 'open_list_only'],
    ['other: register of the free zone not probed (a zone)', 'register_not_tried'],
    ['not_a_company: vessel', 'vessel'],
    ['not_a_company: natural person', 'natural_person'],
    ['a new reason', 'other_reason'],
  ] as const) {
    expect(classOf('noSearchWasMade', reason)).toBe(name);
    expect(searched).not.toContain(name);
  }
  // No row in the coverage file: the steps and the type of the entity give the class.
  expect(classOf('notInTheCoverageFile', '', 'company', true)).toBe('owner_named_and_not_searched');
  expect(classOf('notInTheCoverageFile', '', 'vessel')).toBe('vessel');
  expect(classOf('notInTheCoverageFile', '')).toBe('no_reason_recorded');
});

test('the data file of the figure holds counts only, and its classes sum to stop 6', () => {
  const data = reportDataOf(counts, { releaseOfTheSet: 'set-1', releaseOfTheChains: 'chains' });
  expect(data).not.toMatch(/w\d|second_holder|manager/);
  const lines = data.trim().split('\n');
  expect(lines[0]).toBe('layer,stop,group,class,entities,day,set');
  expect(lines).toContain('All,2,,,3,2026-12-11,set-1');
  expect(lines).toContain('Finance,1,,,1,2026-12-11,set-1');
  expect(lines).toContain(
    'All,6,searched,searched_shareholders_need_a_fee_or_a_sign_in,1,2026-12-11,set-1',
  );
  expect(lines).toContain('All,6,notSearched,register_refused_the_tool,1,2026-12-11,set-1');
  expect(lines).toContain('All,6,notSearched,no_reason_recorded,1,2026-12-11,set-1');
  // Each entity under watch is in one row of its layer and in one row of "All".
  const total = (layer: string) =>
    lines
      .filter((line) => line.startsWith(`${layer},`))
      .reduce((sum, line) => sum + Number(line.split(',')[4]), 0);
  expect(total('All')).toBe(10);
  expect(total('Pay') + total('Finance') + total('Fight')).toBe(10);
  expect(filesOf(counts)['stop6-classes.csv']).toContain(
    '"All";"notSearched";"register_refused_the_tool";"1";"3"',
  );
});

test('two relations of one holding never add their shares', () => {
  const twice: ReleaseFiles = {
    entities,
    relations: [
      ...relations,
      { ...relations.find((one) => one['id'] === 'holder>owns>w2'), id: 'again' },
    ],
    claims: [
      ...claims,
      ...claims
        .filter((one) => one['subject_id'] === 'holder>owns>w2')
        .map((one) => ({ ...one, subject_id: 'again', claim_id: 'again/share_pct' })),
    ],
  };
  const again = part5Counts(twice, { searches: null, coverage: null, hiddenOwners: null }, DAY);
  expect(again.ownershipRules.relationsThatRepeatAHolding).toBe(1);
  // The holder still has 30%, so the rule of the United Kingdom still finds no holder above 50%.
  expect(again.ownershipRules.rows[1]?.second.uk).toBe('joint_arrangement_not_shown');
  expect(again.ownershipRules.rows[1]?.first.uk).toBe('does_not_apply');
});
