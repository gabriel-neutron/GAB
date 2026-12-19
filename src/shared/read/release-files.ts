// The files of a release, fetched from the folder the application was built with. The reader of
// the files lives in `@gab/release`, and the writer of the release uses the same one.

import { siteManifestShape, type SiteManifest } from '@gab/release/site-manifest';
import { claimShardOf, MAP_CLAIMS } from '@gab/release/claim-shards';
import { readReleaseRows } from '@gab/release/release-table';
import {
  readSiteRelease,
  RELATION_COLUMNS,
  relationOfRow,
  type SiteRelation,
  type SiteRelease,
} from '@gab/release/site-release';
import { z } from 'zod';

const listing = z.object({ files: z.array(z.object({ path: z.string() })) });

/** The site holds no release folder: no manifest answers, or the host serves a page in its place. */
export class ReleaseAbsent extends Error {}

async function textOf(address: URL): Promise<string> {
  let answer: Response;
  try {
    answer = await fetch(address);
  } catch {
    throw new Error(`The release file ${address.pathname} cannot be fetched.`);
  }
  if (!answer.ok) {
    throw new Error(`The release file ${address.pathname} answered ${answer.status}.`);
  }
  return answer.text();
}

async function manifestOf(folder: URL): Promise<{ text: string; json: unknown }> {
  let text: string;
  try {
    text = await textOf(new URL('manifest.json', folder));
  } catch (cause) {
    throw new ReleaseAbsent(cause instanceof Error ? cause.message : 'No release manifest.');
  }
  try {
    return { text, json: JSON.parse(text) };
  } catch {
    throw new ReleaseAbsent(
      'The release manifest is not JSON. The host may serve a page in its place.',
    );
  }
}

/** Reads only the manifest of the release at `folder`. A page that shows the counts, the dates
 * and the addresses of a release does not fetch the files of the record. */
export async function fetchManifest(folder: URL): Promise<SiteManifest> {
  const read = siteManifestShape.safeParse((await manifestOf(folder)).json);
  if (!read.success) throw new Error('The release manifest is not the manifest of a release.');
  return read.data;
}

/** One row of entities.csv: what a list of the entities shows. */
export interface ReleaseEntity {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly documentIds: readonly string[];
}

/** Reads only entities.csv of the release at `folder`. The claims file is large, and a list of
 * the entities does not need it. */
export async function fetchEntities(folder: URL): Promise<readonly ReleaseEntity[]> {
  const [, text] = await Promise.all([manifestOf(folder), textOf(new URL('entities.csv', folder))]);
  return readReleaseRows('entities.csv', text, ['id', 'type', 'label', 'document_ids']).map(
    (row) => ({
      id: row['id'] ?? '',
      type: row['type'] ?? '',
      label: row['label'] ?? '',
      documentIds: (row['document_ids'] ?? '').split(' ').filter((id) => id !== ''),
    }),
  );
}

/** Reads only relations.csv of the release at `folder`. The caller reads the manifest, through
 * `fetchEntities`, so an absent release is found one time. A day that only a claim gives is not
 * on a relation here: the claims of an entity give it (`dayClaimsOf`). */
export async function fetchRelations(folder: URL): Promise<readonly SiteRelation[]> {
  const text = await textOf(new URL('relations.csv', folder));
  return readReleaseRows('relations.csv', text, RELATION_COLUMNS).map((row) =>
    relationOfRow(row, new Map()),
  );
}

/** Reads the shard of claims.csv that holds each claim about `entityId`. The shard holds the
 * claims of other entities too. */
export const fetchClaimShard = (folder: URL, entityId: string): Promise<string> =>
  textOf(new URL(claimShardOf(entityId), folder));

/** Reads the rows of claims.csv that the canvas of the map draws. */
export const fetchMapClaims = (folder: URL): Promise<string> => textOf(new URL(MAP_CLAIMS, folder));

/** Reads entities.geojson of the release at `folder`: the place of each entity that has one. */
export const fetchGeojson = (folder: URL): Promise<string> =>
  textOf(new URL('entities.geojson', folder));

/** Reads the release at `folder`: its manifest, then each file that the manifest lists. With
 * `entityId`, the claims are the shard of that entity and not the whole claims file. Such a release
 * is complete only for the entity, its relations and, for a site, its events. */
export async function fetchRelease(folder: URL, entityId?: string): Promise<SiteRelease> {
  const { text: manifest, json } = await manifestOf(folder);
  const listed = listing.safeParse(json);
  if (!listed.success) throw new Error('The release manifest does not list files.');
  const files = new Map([['manifest.json', manifest]]);
  // The reader reads no JSON-LD file, and the host serves the large one from another origin. So
  // the page does not fetch it, and the read sees an empty file in its place.
  const texts = await Promise.all(
    listed.data.files.map(
      async ({ path }) =>
        [
          path,
          path.endsWith('.jsonld')
            ? ''
            : path === 'claims.csv' && entityId !== undefined
              ? await fetchClaimShard(folder, entityId)
              : await textOf(new URL(path, folder)),
        ] as const,
    ),
  );
  for (const [path, text] of texts) files.set(path, text);
  return readSiteRelease(files);
}
