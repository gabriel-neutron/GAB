import { expect, test } from 'vitest';

import { pairRating, readSiteRelease } from './site-release.ts';
import { SiteReleaseFault } from './site-release-fault.ts';

const VESSEL = '0a1f0000-0000-4000-8000-000000000001';

const FIXTURE = import.meta.glob<string>('../../site/fixtures/release/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The fixed release with one text replaced in each file that holds it. */
const changed = (from: string, to: string) =>
  readSiteRelease(
    new Map(
      Object.entries(FIXTURE).map(([path, text]) => [
        path.split('/').pop() ?? path,
        text.replaceAll(from, to),
      ]),
    ),
  );

test('the fixed release is read as it stands', () => {
  expect(changed('no such text', 'x').entities.length).toBeGreaterThan(0);
});

test.each([
  'javascript:alert(1)',
  'data:text/html;charset=utf-8',
  '//evil.example/x',
  '../manifest.json',
])('a contact address %s refuses the release', (address) => {
  expect(() => changed('https://example.org/report-an-error', address)).toThrow(SiteReleaseFault);
});

test.each(['..', 'a:b', 'index.html', 'a b'])(
  'a claim key "%s" that cannot be a path refuses the release',
  (key) => {
    expect(() => changed(`${VESSEL}/imo`, `${VESSEL}/${key}`)).toThrow(SiteReleaseFault);
  },
);

test('an entity identifier with a slash refuses the release', () => {
  expect(() => changed(VESSEL, 'ship/one')).toThrow(/holds a "\/"/u);
});

test('two claim keys that differ only by case refuse the release', () => {
  expect(() => changed(`${VESSEL}/flag`, `${VESSEL}/IMO`)).toThrow(/case/u);
});

test('a page shows the pair, "not rated", or nothing when the release hides the pair', () => {
  const manifest = { showNatoPair: true } as Parameters<typeof pairRating>[0];
  const hidden = { showNatoPair: false } as Parameters<typeof pairRating>[0];
  const pair = { letter: 'B', digit: '2' };
  expect(pairRating(manifest, { pair })).toEqual({ shown: true, pair });
  expect(pairRating(manifest, { pair: null })).toEqual({ shown: true, pair: null });
  expect(pairRating(hidden, { pair })).toEqual({ shown: false });
});

test('the site reads the method of geolocation of an entity with a place', () => {
  const methods = changed('no such text', 'x').entities.map((one) => one.geolocationMethod);
  expect(methods).toContain('register_address');
  expect(methods).toContain(null);
});

// An older release has no such column: its header and its rows end at the sources.
const withoutColumn = (name: string, text: string): string =>
  name === 'entities.csv'
    ? text
        .replace('document_ids,geolocation_method', 'document_ids')
        .replace(/^(0a1f[^\n]*?),[a-z_]*$/gmu, '$1')
    : text;

test('a release before the column of the methods is still read, and its entities have none', () => {
  const release = readSiteRelease(
    new Map(
      Object.entries(FIXTURE).map(([path, text]) => {
        const name = path.split('/').pop() ?? path;
        return [name, withoutColumn(name, text)] as const;
      }),
    ),
  );
  expect(release.entities.length).toBeGreaterThan(0);
  expect(release.entities.every((one) => one.geolocationMethod === null)).toBe(true);
});

test('the site reads the documents of a release, and a release before the file has none', () => {
  const files = Object.entries(FIXTURE).map(
    ([path, text]) => [path.split('/').pop() ?? path, text] as const,
  );
  expect(readSiteRelease(new Map(files)).documents).toContainEqual({
    documentId: 'news',
    title: 'A tanker changes hands',
    address: 'https://news.example.org/tanker',
    readOn: '2026-09-28',
    docType: 'other',
  });
  const older = files
    .filter(([name]) => name !== 'documents.csv')
    .map(([name, text]): readonly [string, string] => {
      if (name !== 'manifest.json') return [name, text];
      const manifest = JSON.parse(text) as { files: { path: string }[] };
      const kept = manifest.files.filter((one) => one.path !== 'documents.csv');
      return [name, JSON.stringify({ ...manifest, files: kept })];
    });
  expect(readSiteRelease(new Map(older)).documents).toEqual([]);
});
