// The map of a release reads its own small file of claims. The canvas must draw the same as from the
// whole release.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CLAIM_COLUMNS, claimShards, MAP_CLAIMS } from '@gab/release/claim-shards';
import { SEEDED_RELATION_TYPES } from '@gab/proposal/relation-types';
import { shareWords } from '@gab/proposal/share';
import { readReleaseRows } from '@gab/release/release-table';
import { readSiteRelease } from '@gab/release/site-release';
import { expect, test } from 'vitest';

import type { Corpus } from '@/shared/read/model';
import { corpusFromRelease, mapCorpusOf } from '@/shared/read/release-corpus';

import { chainView } from './chain-view';
import { project } from './projection';

const FOLDER = join(import.meta.dirname, '../../../packages/site/fixtures/release');
const files = new Map(
  readdirSync(FOLDER).map((one) => [one, readFileSync(join(FOLDER, one), 'utf8')]),
);
const text = (path: string): string => files.get(path) ?? '';
// The fixture gives no share, and the map writes the share of a line. So one claim becomes a share.
files.set('claims.csv', text('claims.csv').replace(',observed_on,2025-02-03,', ',share_pct,40.4,'));
const release = readSiteRelease(files);
const relationTypes = SEEDED_RELATION_TYPES.map((one) => ({ ...one, retired: false }));
const whole = corpusFromRelease(release, relationTypes);
const shards = claimShards(text('claims.csv'), text('relations.csv'), text('entities.csv'));

test('the map draws the same from its own rows and from the whole release', () => {
  const rows = readReleaseRows('claims.csv', shards.get(MAP_CLAIMS) ?? '', CLAIM_COLUMNS);
  const light = mapCorpusOf(
    release.entities,
    release.relations,
    text('entities.geojson'),
    rows,
    relationTypes,
  );
  const drawn = (corpus: Corpus) => {
    const projection = project(corpus, []);
    return {
      entities: projection.entities.map((one) => ({
        ...one,
        sources: [],
        attrs: one.attrs['asset_kind']?.v,
      })),
      shares: corpus.relations.map((one) => [one.id, shareWords(one.attrs)]),
      links: projection.links.map((one) => one.id),
      chain: chainView(corpus, projection),
    };
  };
  expect(drawn(light).entities.length).toBeGreaterThan(0);
  expect(drawn(light).shares.map(([, words]) => words)).toContain('share 40.4%');
  expect(drawn(light)).toStrictEqual(drawn(whole));
});
