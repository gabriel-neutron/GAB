import { createHash } from 'node:crypto';

import { readEventImages as readImageRows } from '@gab/release/event-images';
import { siteManifestShape } from '@gab/release/site-manifest';
import { expect, test } from 'vitest';

import { csvExport } from './csv-export.ts';
import { EventImageFault, eventImagesExport, readEventImages } from './event-images.ts';
import { releaseFiles } from './release-files.ts';
import { readReleaseManifest } from './release-manifest.ts';
import { geojsonExport } from './geojson-export.ts';
import type { ReleaseRecord } from './release-record.ts';

const EVENT = '00000000-0000-4000-8000-0000000000e1';
const NAME = 'claimed attack — Afipsky refinery — 2026-05-15';

const RECORD: ReleaseRecord = {
  entities: [
    {
      id: EVENT,
      type: 'event',
      label: NAME,
      origin_label: 'Validated manually by the operator, on 2026-10-08',
      sources: ['doc_a'],
      geom: null,
    },
  ],
  relations: [],
  claims: [],
  merges: [],
  documents: new Map([
    [
      'doc_a',
      {
        id: 'doc_a',
        title: 'A post',
        uri: 'https://example.org/a',
        retrieved_at: '2026-10-01',
        licence: 'public-domain',
        provider: null,
      },
    ],
  ]),
  nameCandidates: { proposed: 0, confirmed: 0, refused: 0 },
  disclaimer: '',
  natoPairs: null,
};

const HEADING = {
  version: '1.0',
  date: '2026-11-08',
  title: 'GAB dataset, version 1.0 of 08/11/2026.',
  disclaimer: 'About this data.',
};

test('an event is a row of the entity CSV', () => {
  const csv = csvExport(RECORD, '').find((file) => file.path === 'entities.csv')?.text ?? '';
  expect(csv).toContain(NAME);
  expect(csv).toContain(',event,');
});

test('an event has no position, so the GeoJSON of the map holds no feature for it', () => {
  expect(JSON.parse(geojsonExport(RECORD, HEADING).text)).toMatchObject({ features: [] });
});

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const HASH = createHash('sha256').update(JPEG).digest('hex');

const side = (
  side: 'before' | 'after',
  document: string | null,
  tried: string | null = null,
): NonNullable<ReleaseRecord['eventImages']>[number] => ({
  event_id: EVENT,
  side,
  document_id: document,
  s3_key: document === null ? null : `key/${document}`,
  sha256: document === null ? null : HASH,
  scene_id: document === null ? null : 'S2A_scene',
  scene_day: document === null ? null : '2026-05-10',
  cloud: document === null ? null : 0.05,
  attribution: document === null ? null : 'Contains modified Copernicus Sentinel data 2026',
  tried,
});

const WITH_IMAGES: ReleaseRecord = {
  ...RECORD,
  disclaimer: 'Report an error: `<link>`\nCorrections: `<link>`',
  eventImages: [side('before', 'doc_s2'), side('after', null, 'no clear image after: tried')],
};

test('the image file gives the path and the credit of an image, and the tried text of a miss', () => {
  const read = readImageRows(eventImagesExport(WITH_IMAGES, 'GAB').text).get(EVENT);
  expect(read).toEqual({
    before: {
      path: 'images/doc_s2.jpg',
      day: '2026-05-10',
      scene: 'S2A_scene',
      cloud: 0.05,
      attribution: 'Contains modified Copernicus Sentinel data 2026',
    },
    after: { tried: 'no clear image after: tried' },
  });
});

test('the release copies each image once, and lists it apart from the files', async () => {
  const keys: string[] = [];
  const twice = {
    ...WITH_IMAGES,
    eventImages: [side('before', 'doc_s2'), side('after', 'doc_s2')],
  };
  const images = await readEventImages(twice, (key) => {
    keys.push(key);
    return Promise.resolve(JPEG);
  });
  expect(keys).toEqual(['key/doc_s2']);
  const manifest = readReleaseManifest(
    JSON.stringify({
      contacts: { reportError: 'https://e.org/a', rightOfReply: 'https://e.org/b' },
    }),
    new Date('2026-11-08T00:00:00Z'),
  );
  const { files } = releaseFiles(twice, manifest, null, null, null, images);
  const listed = siteManifestShape.parse(
    JSON.parse(files.find((file) => file.path === 'manifest.json')?.text ?? ''),
  );
  expect(listed.images).toEqual([{ path: 'images/doc_s2.jpg', bytes: JPEG.length, sha256: HASH }]);
  expect(listed.files.map((file) => file.path)).toContain('event-images.csv');
});

test('an image that does not match its hash, or images above the cap, stop the release', async () => {
  await expect(
    readEventImages(WITH_IMAGES, () => Promise.resolve(new Uint8Array([1]))),
  ).rejects.toThrow(EventImageFault);
  await expect(
    readEventImages(WITH_IMAGES, () => Promise.resolve(JPEG), JPEG.length - 1),
  ).rejects.toThrow(/above/u);
});

test('a release with no image reads no object of the store', async () => {
  expect(await readEventImages(RECORD, () => Promise.reject(new Error('no store')))).toEqual([]);
});
