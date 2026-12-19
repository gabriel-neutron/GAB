// The panel of one entity reads one shard of the claims. Its dossier must be the dossier that the
// whole release gives, for each entity and each relation of the fixture release.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CLAIM_COLUMNS, claimShardOf, claimShards } from '@gab/release/claim-shards';
import { SEEDED_RELATION_TYPES } from '@gab/proposal/relation-types';
import { withEvents } from '@gab/release/event-fixture';
import { readReleaseRows } from '@gab/release/release-table';
import { readSiteRelease, RELATION_COLUMNS, relationOfRow } from '@gab/release/site-release';
import { expect, test } from 'vitest';

import type { Corpus } from '@/shared/read/model';
import {
  corpusFromRelease,
  entityCorpusOf,
  selectionEntitiesOf,
} from '@/shared/read/release-corpus';

import { readDossier, readRelation } from './dossier';
import { releaseFactsOf } from './release-facts';

const FOLDER = join(import.meta.dirname, '../../../packages/site/fixtures/release');
const text = (path: string): string => readFileSync(join(FOLDER, path), 'utf8');

const manifest = text('manifest.json');
const listed: unknown = JSON.parse(manifest);
const paths =
  typeof listed === 'object' && listed !== null && 'files' in listed && Array.isArray(listed.files)
    ? listed.files.flatMap((one: unknown) =>
        typeof one === 'object' && one !== null && 'path' in one && typeof one.path === 'string'
          ? [one.path]
          : [],
      )
    : [];
const release = readSiteRelease(
  new Map([['manifest.json', manifest], ...paths.map((path) => [path, text(path)] as const)]),
);
const relationTypes = SEEDED_RELATION_TYPES.map((one) => ({ ...one, retired: false }));
const whole = corpusFromRelease(release, relationTypes);
const shards = claimShards(text('claims.csv'), text('relations.csv'), text('entities.csv'));

// The relations as the page reads them: the days of the rows only. The shard gives the others.
const relationRows = readReleaseRows('relations.csv', text('relations.csv'), RELATION_COLUMNS).map(
  (row) => relationOfRow(row, new Map()),
);

const corpusOf = (entityId: string): Corpus =>
  entityCorpusOf(
    entityId,
    release.entities,
    relationRows,
    text('entities.geojson'),
    readReleaseRows('claims.csv', shards.get(claimShardOf(entityId)) ?? '', CLAIM_COLUMNS),
    relationTypes,
  );

// The edit view reads the choices of a link, and a panel has no edit view.
const shown = (dossier: ReturnType<typeof readDossier>) =>
  dossier === null ? null : { ...dossier, linkChoices: null };

test('each shard is written, an empty one too, with the header of claims.csv', () => {
  expect(shards.size).toBe(1025);
  for (const shard of shards.values()) expect(shard).toContain('claim_id,claim_kind');
});

test('the dossier of each entity from its shard is the dossier of the whole release', () => {
  expect(release.entities.length).toBeGreaterThan(0);
  for (const entity of release.entities)
    expect(shown(readDossier(corpusOf(entity.id), entity.id, [], []))).toStrictEqual(
      shown(readDossier(whole, entity.id, [], [])),
    );
});

test('the dossier of each relation from the shard of its start is the dossier of the whole release', () => {
  expect(release.relations.length).toBeGreaterThan(0);
  for (const relation of release.relations)
    expect(readRelation(corpusOf(relation.fromId), relation.id)).toStrictEqual(
      readRelation(whole, relation.id),
    );
});

test('a selection read from its shards gives the attributes and documents of the whole release', () => {
  const ids = new Set(release.entities.filter((_, at) => at % 2 === 0).map((one) => one.id));
  const paths = new Set([...ids].map((id) => claimShardOf(id)));
  const rows = [...paths].flatMap((path) =>
    readReleaseRows('claims.csv', shards.get(path) ?? '', CLAIM_COLUMNS),
  );
  const picked = selectionEntitiesOf(ids, release.entities, relationRows, rows, relationTypes);
  const pick = (one: Corpus['entities'][number]) => ({
    id: one.id,
    attrs: one.attrs,
    sources: one.sources,
  });
  expect(picked.map(pick)).toStrictEqual(whole.entities.filter((one) => ids.has(one.id)).map(pick));
});

// The page of an entity reads the release with one shard in the place of claims.csv.
test('the page of each entity, with its events, is the same from its shard and from the whole release', () => {
  const files = withEvents(
    new Map([['manifest.json', manifest], ...paths.map((path) => [path, text(path)] as const)]),
  );
  const textOf = (path: string): string => files.get(path) ?? '';
  const full = readSiteRelease(files);
  const parts = claimShards(textOf('claims.csv'), textOf('relations.csv'), textOf('entities.csv'));
  const fullCorpus = corpusFromRelease(full, relationTypes);
  const withEvent = full.entities.filter((one) => releaseFactsOf(full, one.id, true).events);
  expect(withEvent.length).toBeGreaterThan(0);
  for (const { id } of full.entities) {
    const own = readSiteRelease(
      new Map([...files, ['claims.csv', parts.get(claimShardOf(id)) ?? '']]),
    );
    expect(releaseFactsOf(own, id, true)).toStrictEqual(releaseFactsOf(full, id, true));
    expect(shown(readDossier(corpusFromRelease(own, relationTypes), id, [], []))).toStrictEqual(
      shown(readDossier(fullCorpus, id, [], [])),
    );
  }
});
