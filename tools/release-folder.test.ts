import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPORT_FILES } from '@gab/release/report-files';

import { expect, test } from 'vitest';
import { z } from 'zod';

import { claimShardFolder, releaseAssets } from './release-folder.ts';

const FOLDER = join(import.meta.dirname, '../packages/site/fixtures/release');

const listed = z
  .object({
    files: z.array(z.object({ path: z.string(), sha256: z.string() })),
    changelog: z.object({ path: z.string() }),
  })
  .parse(JSON.parse(readFileSync(join(FOLDER, 'manifest.json'), 'utf8')));

test('the build copies every file of the release, byte for byte', () => {
  const copies = new Map(releaseAssets(FOLDER).map((one) => [one.fileName, one.source]));
  for (const file of listed.files) {
    const copy = copies.get(`release/${file.path}`);
    expect(copy).toBeDefined();
    expect(copy?.equals(readFileSync(join(FOLDER, file.path)))).toBe(true);
  }
  expect(copies.has('release/manifest.json')).toBe(true);
  // The downloads page links the changelog by the path that the manifest names.
  expect(copies.has(`release/${listed.changelog.path}`)).toBe(true);
});

test('the build copies a listed image below the folder, and no file that the list leaves out', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gab-images-'));
  mkdirSync(join(folder, 'images'));
  writeFileSync(join(folder, 'images', 'doc_a.jpg'), Buffer.from([0xff, 0xd8, 0xff]));
  writeFileSync(join(folder, 'other.csv'), 'x');
  const copies = releaseAssets(folder, 'release', ['images/doc_a.jpg', 'images/doc_b.jpg']);
  expect(copies.map((one) => one.fileName)).toEqual(['release/images/doc_a.jpg']);
});

test('the build writes each shard of the claims from the release folder', () => {
  const emitted: { fileName: string; source: string }[] = [];
  const plugin = claimShardFolder(FOLDER);
  const write = plugin.generateBundle;
  if (typeof write !== 'function') throw new Error('The plugin writes no file.');
  Reflect.apply(write, { emitFile: (file: (typeof emitted)[number]) => emitted.push(file) }, []);
  expect(emitted).toHaveLength(1025);
  expect(
    emitted.every((one) => /^release\/claim-shards\/(?:[0-9a-f]{3}|map)\.csv$/u.test(one.fileName)),
  ).toBe(true);
  expect(emitted.some((one) => one.source.split('\n').length > 3)).toBe(true);
});

test('a folder with no claims file gets no shard', () => {
  const plugin = claimShardFolder(mkdtempSync(join(tmpdir(), 'gab-release-')));
  const emitted: unknown[] = [];
  const write = plugin.generateBundle;
  if (typeof write !== 'function') throw new Error('The plugin writes no file.');
  Reflect.apply(write, { emitFile: (file: unknown) => emitted.push(file) }, []);
  expect(emitted).toStrictEqual([]);
});

test('the report folder copies the three data files and no other file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gab-report-'));
  for (const name of [...Object.values(REPORT_FILES), 'private-notes.txt'])
    writeFileSync(join(folder, name), 'x');
  const names = releaseAssets(folder, 'report', Object.values(REPORT_FILES)).map(
    (one) => one.fileName,
  );
  expect(names.sort()).toStrictEqual(
    Object.values(REPORT_FILES)
      .map((name) => `report/${name}`)
      .sort(),
  );
});
