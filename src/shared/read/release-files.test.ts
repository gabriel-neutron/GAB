import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { siteManifestShape } from '@gab/release/site-manifest';
import { afterEach, expect, test, vi } from 'vitest';

import {
  fetchEntities,
  fetchManifest,
  fetchRelations,
  fetchRelease,
  ReleaseAbsent,
} from './release-files';

const FOLDER = new URL('http://site.test/release/');

const stubFetch = (answer: (path: string) => Response): void => {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: URL) => Promise.resolve(answer(input.pathname))),
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the read of the entities fetches the manifest and entities.csv, and not the claims', async () => {
  const asked: string[] = [];
  stubFetch((path) => {
    asked.push(path);
    if (path.endsWith('manifest.json')) return new Response('{}');
    if (path.endsWith('entities.csv'))
      return new Response('# preamble\nid,type,label,document_ids\ne1,vessel,ABHRA,doc_a doc_b\n');
    return new Response('no', { status: 500 });
  });
  expect(await fetchEntities(FOLDER)).toEqual([
    { id: 'e1', type: 'vessel', label: 'ABHRA', documentIds: ['doc_a', 'doc_b'] },
  ]);
  expect(asked.sort()).toEqual(['/release/entities.csv', '/release/manifest.json']);
});

test('the read of the relations fetches relations.csv only, and not the claims', async () => {
  const asked: string[] = [];
  stubFetch((path) => {
    asked.push(path);
    if (path.endsWith('relations.csv'))
      return new Response(
        '# preamble\nid,type,from_id,from_label,to_id,to_label,valid_from,valid_to,origin_label,licence\n' +
          'r1,owns,e1,One,e2,Two,2024-01-02,,Accepted,CC-BY-4.0\n',
      );
    return new Response('no', { status: 500 });
  });
  expect(await fetchRelations(FOLDER)).toEqual([
    {
      id: 'r1',
      type: 'owns',
      fromId: 'e1',
      fromLabel: 'One',
      toId: 'e2',
      toLabel: 'Two',
      validFrom: '2024-01-02',
      validTo: null,
      originLabel: 'Accepted',
      licence: 'CC-BY-4.0',
    },
  ]);
  expect(asked).toEqual(['/release/relations.csv']);
});

test('a folder with no manifest is an absent release', async () => {
  stubFetch(() => new Response('no', { status: 404 }));
  await expect(fetchRelease(FOLDER)).rejects.toBeInstanceOf(ReleaseAbsent);
});

test('a page served in place of the manifest is an absent release', async () => {
  stubFetch(() => new Response('<html></html>'));
  await expect(fetchRelease(FOLDER)).rejects.toBeInstanceOf(ReleaseAbsent);
});

test('a listed file that is missing is a fault, and not an absent release', async () => {
  stubFetch((path) =>
    path.endsWith('manifest.json')
      ? new Response(JSON.stringify({ files: [{ path: 'entities.csv' }] }))
      : new Response('no', { status: 500 }),
  );
  const fault = await fetchRelease(FOLDER).then(
    () => null,
    (cause: unknown) => cause,
  );
  expect(fault).toBeInstanceOf(Error);
  expect(fault).not.toBeInstanceOf(ReleaseAbsent);
});

test('the page does not fetch a JSON-LD file of the release', async () => {
  const asked: string[] = [];
  stubFetch((path) => {
    asked.push(path);
    return path.endsWith('manifest.json')
      ? new Response(JSON.stringify({ files: [{ path: 'dataset.jsonld' }] }))
      : new Response('no', { status: 500 });
  });
  await fetchRelease(FOLDER).catch(() => null);
  expect(asked).toEqual(['/release/manifest.json']);
});

test('the read of the manifest fetches the manifest and no file of the record', async () => {
  const manifest = readFileSync(
    join(import.meta.dirname, '../../../packages/site/fixtures/release/manifest.json'),
    'utf8',
  );
  const asked: string[] = [];
  stubFetch((path) => {
    asked.push(path);
    return new Response(manifest);
  });
  const read = await fetchManifest(FOLDER);
  expect(asked).toEqual(['/release/manifest.json']);
  expect(read.version).toBe(siteManifestShape.parse(JSON.parse(manifest)).version);
});

test('a folder with no manifest is an absent release for the read of the manifest', async () => {
  stubFetch(() => new Response('<html></html>'));
  await expect(fetchManifest(FOLDER)).rejects.toBeInstanceOf(ReleaseAbsent);
});
