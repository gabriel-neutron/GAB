// One record, read twice: over HTTP from the read service, and from the files of the release that
// the same record wrote. Each entity page that the release holds must come out the same from both
// reads (ADR 0028). The page is the one the application draws, and the test compares it.

import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readSiteRelease } from '@gab/release/site-release';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { loadCorpus } from '@/shared/read/corpus';
import type { Corpus, TypeVocabulary } from '@/shared/read/model';
import { corpusFromRelease } from '@/shared/read/release-corpus';
import { loadEntityTypes, loadRelationTypes } from '@/shared/read/vocabulary';

import { readDossier } from './dossier';

const ROOT = join(import.meta.dirname, '../../..');

// The release command, as the operator runs it. It reads the test database, because the test
// run names it in the environment, and it writes the site beside the release.
const MANIFEST = {
  version: '1.0',
  date: '2026-11-08',
  contacts: {
    reportError: 'https://example.org/report-an-error',
    rightOfReply: 'https://example.org/corrections',
  },
};

let root = '';
let fromFiles: Corpus;
let fromService: Corpus;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'gab-parity-'));
  const manifest = join(root, 'manifest.json');
  await writeFile(manifest, JSON.stringify(MANIFEST));
  execFileSync(
    'node',
    ['packages/worker/src/main.ts', 'release', '--manifest', manifest, '--out', join(root, 'out')],
    { cwd: ROOT, stdio: 'pipe' },
  );
  const folder = join(root, 'out', `gab-release-${MANIFEST.date}`);
  const files = new Map<string, string>();
  for (const name of await readdir(folder))
    files.set(name, await readFile(join(folder, name), 'utf8'));
  const released = readSiteRelease(files);
  fromFiles = corpusFromRelease(released, await loadRelationTypes());
  fromService = await loadCorpus();
}, 60_000);

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

test('the release holds entities to compare', () => {
  expect(fromFiles.entities.length).toBeGreaterThan(0);
});

// The release makes the public choice: a hidden entity, a hidden relation, a claim and a
// document that a licence keeps back. The read service gives the whole record, so it is cut down
// to what the release holds before the two are compared. What is left must be the same value, with
// the same sources.
const withinRelease = (service: Corpus, files: Corpus): Corpus => {
  const entities = new Map(files.entities.map((one) => [one.id, one]));
  const relations = new Map(files.relations.map((one) => [one.id, one]));
  return {
    ...service,
    entities: service.entities.flatMap((one) => {
      const held = entities.get(one.id);
      if (held === undefined) return [];
      const attrs = Object.fromEntries(
        Object.entries(one.attrs)
          .filter(([key]) => key in held.attrs)
          .map(([key, value]) => [
            key,
            { ...value, src: value.src.filter((id) => held.attrs[key]?.src.includes(id)) },
          ]),
      );
      // Departure: a release holds no source list for the row of an entity. The
      // reader of the files gives the row the documents of all its claims. The service can hold
      // a claim document that its row list lacks, so the row list of the release stands for both
      // reads. The sources of each claim stay in the comparison.
      return [{ ...one, attrs, sources: held.sources }];
    }),
    // The service states no order for its rows, and a release gives them by identifier.
    relations: service.relations
      .toSorted((one, other) => (one.id < other.id ? -1 : 1))
      .flatMap((one) => {
        const held = relations.get(one.id);
        return held === undefined
          ? []
          : [
              {
                ...one,
                // The release keeps an attribute only with a source, so the service is cut the same.
                attrs: Object.fromEntries(
                  Object.entries(one.attrs).filter(([key]) => key in held.attrs),
                ),
                sources: one.sources.filter((id) => held.sources.includes(id)),
              },
            ];
      }),
  };
};

// What a reader sees of an entity. The parts that write (the choices of a new link, the type
// chooser, the pending acts, the flag of an extraction) are hidden when the release is read, so
// they are not part of the page that is compared.
const pageOf = (corpus: Corpus, id: string, types: TypeVocabulary) => {
  const dossier = readDossier({ ...corpus, proposals: [] }, id, types, []);
  if (dossier === null) return null;
  // Departure: a release holds the own point of an entity and no precision word, so it cannot
  // borrow the point of a parent, and the map of a release draws own points only. It holds the
  // documents of each claim and no list for the row. So `drawnOnMap`, `positionFrom`, `positionChain`
  // and `entitySources` are left out, as are the parts that write: the choices of a new link, the type
  // chooser, the pending acts and the flag of an extraction.
  return {
    entityId: dossier.entityId,
    label: dossier.label,
    type: dossier.type,
    proposedType: dossier.proposedType,
    decision: dossier.decision,
    affiliation: dossier.affiliation,
    sourceDay: dossier.sourceDay,
    identity: dossier.identity,
    rows: dossier.rows,
    relations: dossier.relations,
    sources: dossier.sources.map((card) => ({ ...card, extractable: false })),
  };
};

test('each entity page of the release is the page of the read service', async () => {
  const types = await loadEntityTypes();
  const pages = (corpus: Corpus) => fromFiles.entities.map((one) => pageOf(corpus, one.id, types));
  expect(pages(fromFiles)).toStrictEqual(pages(withinRelease(fromService, fromFiles)));
});

// A comparison of two empty pages passes, so the pages must hold something to compare.
test('the compared pages hold claims and relations', () => {
  const dossiers = fromFiles.entities.map((one) => pageOf(fromFiles, one.id, []));
  expect(dossiers.some((page) => (page?.rows.length ?? 0) > 0)).toBe(true);
  expect(dossiers.some((page) => (page?.relations.length ?? 0) > 0)).toBe(true);
});

// A stored fact of a relation shows on its line in the release as it does on the live page.
test('each stored fact of a relation shows on the line of both pages', () => {
  const shown = (corpus: Corpus) =>
    fromFiles.entities.flatMap(
      (one) => pageOf(corpus, one.id, [])?.relations.map((line) => [line.id, line.facts]) ?? [],
    );
  expect(shown(fromFiles)).toStrictEqual(shown(withinRelease(fromService, fromFiles)));
});
