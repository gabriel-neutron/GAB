import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import {
  checkStatuses,
  euList,
  findingsOf,
  scopeOf,
  sdnList,
  ukList,
  type Designation,
  type Lists,
} from './designation-status-rules.ts';
import {
  designationsInScope,
  findingsFile,
  readDatabase,
  readLists,
  readReleaseRecord,
} from './designation-status.ts';

const ON = '2026-12-11';

const SDN = [
  '51280,"LNG BETA SHIPPING PTE LTD",-0- ,"RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"x"',
  '17013,"VTB BANK",-0- ,"RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"a line',
  'that goes on, 99999, in a quoted text"',
  '',
].join('\r\n');
const UK = [
  'Report Date: 11-Dec-2026',
  'Last Updated,Unique ID,OFSI Group ID,UN Reference Number,Name 6',
  '12/11/2026,RUS3185,17285,,ALTRUM GROUP FZCO',
  '12/11/2026,RUS3185,17285,,NOVUS MIDDLE EAST DMCC',
  '04/08/2026,AFG0001,12703,TAe.010,A MONEY EXCHANGE',
  '',
].join('\n');
const EU = [
  '\uFEFFfileGenerationDate;Entity_LogicalId;Entity_EU_ReferenceNumber;Entity_UnitedNationId',
  '10/12/2026;13;EU.27.28;;',
  '10/12/2026;181028;EU.14025.16;;',
  '',
].join('\n');

const lists: Lists = { ofac_sdn: sdnList(SDN), uk_sanctions_list: ukList(UK), eu_fsf: euList(EU) };

test('each parser reads the entry identifiers and the day of its file', () => {
  expect([...sdnList(SDN).entries]).toEqual(['51280', '17013']);
  expect(ukList(UK)).toEqual({ entries: new Set(['RUS3185', 'AFG0001']), fileDay: '2026-12-11' });
  expect(euList(EU)).toEqual({
    entries: new Set(['EU.27.28', 'EU.14025.16']),
    fileDay: '2026-12-10',
  });
});

test('a file with another format stops the run, and is never an empty list', () => {
  expect(() => sdnList('<html>maintenance</html>')).toThrow('holds no entry');
  expect(() => ukList('Unique ID;Name\nRUS3185;X')).toThrow('no header');
  expect(() => euList('Date_file;Entity_logical_id;Subject_type\n1;2;3')).toThrow('no header');
});

const designation = (over: Partial<Designation>): Designation => ({
  relation: 'r',
  party: 'p',
  act: 'a',
  validFrom: '2024-10-30',
  validTo: null,
  status: 'in_force',
  entryId: '51280',
  readOn: '2026-12-11',
  ...over,
});
const kinds = (over: Partial<Designation>, read: Lists = lists) =>
  findingsOf(designation(over), read, ON).map((one) => one.kind);

test.each<[string, Partial<Designation>, string[]]>([
  ['in force, and the entry is in the file', {}, []],
  ['in force, and the entry is gone', { entryId: '40000' }, ['changed']],
  ['removed, and the entry is gone', { status: 'removed', entryId: '40000', validTo: ON }, []],
  ['removed, and the entry is back', { status: 'removed', validTo: '2026-06-30' }, ['changed']],
  ['annulled, and the entry is back', { status: 'annulled', validTo: '2026-06-30' }, ['changed']],
  ['a UK entry', { entryId: 'RUS3185' }, []],
  ['an EU entry', { entryId: 'EU.14025.16' }, []],
  ['an EU entry that is gone', { entryId: 'EU.1.2' }, ['changed']],
  ['no status', { status: null }, ['no_status']],
  ['a word outside the list', { status: 'delisted' }, ['unknown_status']],
  ['no entry identifier', { entryId: null }, ['no_entry']],
  ['an identifier of no list', { entryId: 'Rosneft' }, ['no_entry']],
  ['an identifier that is a number', { entryId: 51280 }, ['no_entry']],
  ['in force after its end', { validTo: '2026-06-30' }, ['interval']],
  ['in force, with an end in the future', { validTo: '2027-01-31' }, []],
  ['removed with no end', { status: 'removed', entryId: '40000' }, ['interval']],
  ['removed with no end, and the entry is back', { status: 'removed' }, ['interval', 'changed']],
])('%s', (_name, over, expected) => {
  expect(kinds(over)).toEqual(expected);
});

test('a party that the authority listed again with the same identifier is not a change', () => {
  const old = designation({ relation: 'old', status: 'removed', validTo: '2026-06-30' });
  const check = checkStatuses([old, designation({ relation: 'new' })], lists, ON);
  expect(check.findings).toEqual([]);
  expect(check.failed).toBe(false);
  expect(checkStatuses([old], lists, ON).failed).toBe(true);
});

test('a run that read no list file fails, and an entry with no identifier does not', () => {
  expect(checkStatuses([designation({})], {}, ON).failed).toBe(true);
  expect(checkStatuses([designation({ entryId: null })], lists, ON).failed).toBe(false);
});

test('a list file that the run did not read never counts as checked', () => {
  expect(kinds({}, { uk_sanctions_list: ukList(UK) })).toEqual(['list_not_read']);
});

test('the counts name each designation once in agree or in a finding', () => {
  const check = checkStatuses(
    [
      designation({ relation: 'r1' }),
      designation({ relation: 'r2', entryId: '40000', readOn: '2026-11-23' }),
      designation({ relation: 'r3', status: null, readOn: null }),
      designation({ relation: 'r4', status: 'removed', entryId: null, validTo: '2026-06-30' }),
    ],
    lists,
    ON,
  );
  expect(check.counts).toMatchObject({
    designations: 4,
    inForce: 2,
    removed: 1,
    annulled: 0,
    agree: 1,
    changed: 1,
    noStatus: 1,
    noEntry: 1,
    oldestRead: '2026-11-23',
    newestRead: '2026-12-11',
  });
  expect(findingsFile(check).split('\n')[1]).toBe(
    '"changed";"r2";"p";"in_force";"ofac_sdn";"40000";"2026-11-23";"the entry is not in the list file"',
  );
});

test('the scope climbs each current owner, and it stops above a designated holder', () => {
  const owns = [
    { owner: 'holder', owned: 'watched', validFrom: null, validTo: null },
    { owner: 'designated', owned: 'holder', validFrom: null, validTo: null },
    { owner: 'above', owned: 'designated', validFrom: null, validTo: null },
    { owner: 'former', owned: 'watched', validFrom: null, validTo: '2025-01-01' },
  ];
  const scope = scopeOf({
    watched: ['watched'],
    owns,
    designated: new Set(['designated']),
    on: ON,
  });
  expect([...scope].sort()).toEqual(['designated', 'holder', 'watched']);
});

test('the database read gives the status, the entry and the newest day of read', async () => {
  const answers: Readonly<Record<string, readonly unknown[]>> = {
    'api.relation': [
      {
        id: 'r1',
        type: 'designated_by',
        src: 'new',
        dst: 'act',
        validFrom: '2024-10-30',
        validTo: null,
        status: { v: 'in_force', src: ['doc_a', 'doc_b'] },
        entry: { v: '51280', src: ['doc_b'] },
      },
      { id: 'r2', type: 'designated_by', src: 'other', dst: 'act', status: null, entry: null },
      { id: 'o1', type: 'owns', src: 'other', dst: 'new', validFrom: null, validTo: null },
      { id: 'r3', type: 'designated_by', src: 'outside', dst: 'act', status: null, entry: null },
    ],
    'api.document': [
      { id: 'doc_a', day: '2026-11-23' },
      { id: 'doc_b', day: '2026-12-11' },
    ],
    'api.entity_alias': [{ absorbed: 'old', survivor: 'new' }],
  };
  const record = await readDatabase({
    query: (text) =>
      Promise.resolve({
        rows: Object.entries(answers).find(([table]) => text.includes(`FROM ${table}`))?.[1] ?? [],
      }),
  });
  // The release names the entity by the id that a merge absorbed.
  const scope = designationsInScope(record, ['old'], ON);
  expect(scope.map((one) => one.relation)).toEqual(['r1', 'r2']);
  expect(scope[0]).toMatchObject({ status: 'in_force', entryId: '51280', readOn: '2026-12-11' });
  expect(scope[1]).toMatchObject({ status: null, entryId: null, readOn: null });
});

test('the release read gives the same facts from the files of a release', () => {
  const claim = (attribute: string, value: string, day: string) => ({
    claim_id: `r1/${attribute}`,
    claim_kind: 'attribute',
    subject_kind: 'relation',
    subject_id: 'r1',
    attribute,
    value,
    document_read_on: day,
  });
  const record = readReleaseRecord({
    entities: [],
    relations: [
      { id: 'r1', type: 'designated_by', from_id: 'p', to_id: 'a', valid_from: '2024-10-30' },
      { id: 'r2', type: 'designated_by', from_id: 'q', to_id: 'a', valid_from: '', valid_to: '' },
      { id: 'o1', type: 'owns', from_id: 'q', to_id: 'p', valid_from: '', valid_to: '' },
    ],
    claims: [
      claim('designation_status', 'removed', '2026-12-11'),
      claim('list_entry_id', '51280', '2026-12-11'),
      claim('valid_to', '2026-06-30', '2026-07-02'),
    ],
  });
  expect(record.designations[0]).toEqual({
    relation: 'r1',
    party: 'p',
    act: 'a',
    validFrom: '2024-10-30',
    validTo: '2026-06-30',
    status: 'removed',
    entryId: '51280',
    readOn: '2026-12-11',
  });
  expect(designationsInScope(record, ['p'], ON)).toHaveLength(2);
});

test('a folder of saved list files gives the lists, and says which file is absent', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'designation-lists-'));
  writeFileSync(join(folder, 'sdn.csv'), SDN);
  writeFileSync(join(folder, 'uk.csv'), '<html>maintenance</html>');
  const read = await readLists(folder);
  expect(read.lists.ofac_sdn?.entries.has('51280')).toBe(true);
  expect(read.lists.uk_sanctions_list).toBeUndefined();
  expect(read.notRead).toEqual({
    uk_sanctions_list: 'The UK Sanctions List has no header that this check can read.',
    eu_fsf: 'the folder holds no eu.csv',
  });
});
