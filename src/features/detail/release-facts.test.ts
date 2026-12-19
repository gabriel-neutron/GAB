import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { QUIET_SITE, SITE, withEvents } from '@gab/release/event-fixture';
import { permanentAddress } from '@gab/release/site-paths';
import { readSiteRelease } from '@gab/release/site-release';
import { expect, test } from 'vitest';

import { releaseFactsOf } from './release-facts';

const FOLDER = join(import.meta.dirname, '../../../packages/site/fixtures/release');
const VESSEL = '0a1f0000-0000-4000-8000-000000000001';
const ABSORBED = '0a1f0000-0000-4000-8000-000000000005';
const COMPANY = '0a1f0000-0000-4000-8000-000000000002';

const files = new Map(
  readdirSync(FOLDER).map((one) => [one, readFileSync(join(FOLDER, one), 'utf8')]),
);
const release = readSiteRelease(withEvents(files));

test('a public vessel gives its IMO number and the identifiers that a merge absorbed', () => {
  const facts = releaseFactsOf(release, VESSEL, true);
  expect(facts.imo).toBe('9000001');
  expect(facts.merged).toEqual([ABSORBED]);
});

test('an entity that is no vessel has no IMO number and no merged identifier', () => {
  const facts = releaseFactsOf(release, COMPANY, true);
  expect(facts.imo).toBeNull();
  expect(facts.merged).toEqual([]);
  expect(facts.events).toBeNull();
});

test('a site gives its events, and a site with none draws no events part', () => {
  const lines = releaseFactsOf(release, SITE, true).events;
  expect(lines?.length).toBeGreaterThan(0);
  expect(releaseFactsOf(release, QUIET_SITE, true).events).toBeNull();
});

test('a page that reads the live record asks for no events', () => {
  expect(releaseFactsOf(release, SITE, false).events).toBeNull();
});

test('an actor has a page of its own only when the release holds it', () => {
  const lines = releaseFactsOf(release, SITE, true).events ?? [];
  const named = lines.filter((line) => line.event.actor !== null);
  expect(named.length).toBeGreaterThan(0);
  for (const line of named)
    expect(line.actorKnown).toBe(release.entityById.has(line.event.actor?.id ?? ''));
});

test('the release gives the documents of the name and the permanent address of an entity', () => {
  const facts = releaseFactsOf(release, VESSEL, true);
  expect(facts.documentIds.length).toBeGreaterThan(0);
  expect(facts.documentIds).toEqual(release.entityById.get(VESSEL)?.documentIds);
  expect(facts.address).toBe(permanentAddress(release.manifest.iriBase, 'entity', VESSEL));
});

test('a page that reads the live record gets no document and no address from the release', () => {
  const facts = releaseFactsOf(release, VESSEL, false);
  expect(facts.documentIds).toEqual([]);
  expect(facts.address).toBeNull();
});

test('a place with no stated method gives no words', () => {
  const unstated = release.entities.find((one) => one.geolocationMethod === 'not_stated');
  expect(unstated).toBeDefined();
  expect(releaseFactsOf(release, unstated?.id ?? '', true).location).toBeNull();
});

test('the release words how it found the place of an entity, and says nothing for an entity with no place', () => {
  const located = release.entities.find(
    (one) => one.geolocationMethod !== null && one.geolocationMethod !== 'not_stated',
  );
  expect(located).toBeDefined();
  const facts = releaseFactsOf(release, located?.id ?? '', true);
  expect(facts.location).not.toBeNull();
  expect(releaseFactsOf(release, '0a1f0000-0000-4000-8000-000000000001', true).location).toBe(
    'coordinates that the source writes',
  );
  const unlocated = release.entities.find((one) => one.geolocationMethod === null);
  expect(releaseFactsOf(release, unlocated?.id ?? '', true).location).toBeNull();
  expect(releaseFactsOf(release, located?.id ?? '', false).location).toBeNull();
});
