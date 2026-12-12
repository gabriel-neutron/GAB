import { expect, test } from 'vitest';

import { ownershipTestExport } from './ownership-test-export.ts';
import type { ReleaseRecord } from './release-record.ts';
import { readReleaseTable } from './release-table.ts';

// An entity of the coverage file of the repository, and one that the release does not hold.
const HELD = '40acf903-452b-46a7-b539-b474d4a67c01';

const record = {
  entities: [{ id: HELD, type: 'company' }],
  documents: new Map([['doc_000000000001', {}]]),
  registerSearches: [
    {
      entity_id: HELD,
      register_case: 'not_published',
      register: 'other',
      searched_on: '2026-12-11',
      query: 'A name',
      recorded_at: '2026-12-11T10:00:00.000000Z',
      // The second document is not a public document of the release.
      documents: ['doc_000000000001', 'doc_000000000002'],
    },
  ],
  hiddenOwners: [{ owned_id: HELD, owner_class: 'natural_person_with_no_designation' }],
} as unknown as ReleaseRecord;

test('the three files of the ownership test hold only rows of a party of the release', () => {
  const [searches, coverage, hidden] = ownershipTestExport(record, 'Title').map((file) => ({
    path: file.path,
    ...readReleaseTable(file.text),
  }));
  expect(searches).toMatchObject({
    path: 'register-searches.csv',
    rows: [
      [
        HELD,
        'not_published',
        'other',
        '2026-12-11',
        'A name',
        '2026-12-11T10:00:00.000000Z',
        'doc_000000000001',
      ],
    ],
  });
  expect(coverage?.path).toBe('chain-coverage.csv');
  expect(coverage?.rows.map((row) => row[0])).toStrictEqual([HELD]);
  expect(coverage?.rows[0]?.slice(2, 5)).toStrictEqual(['no', '', 'stop6']);
  // No identifier of the owner leaves.
  expect(hidden).toMatchObject({
    path: 'hidden-owners.csv',
    header: ['owned_id', 'owner_class'],
    rows: [[HELD, 'natural_person_with_no_designation']],
  });
});

test('a record with no search and no hidden owner gives files with no row', () => {
  const files = ownershipTestExport({ entities: [], documents: new Map() } as never, '');
  expect(files.map((file) => readReleaseTable(file.text).rows)).toStrictEqual([[], [], []]);
});
