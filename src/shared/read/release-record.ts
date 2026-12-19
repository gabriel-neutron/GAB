// The release that the application was built with, read once and held.

import type { SiteManifest } from '@gab/release/site-manifest';
import { CLAIM_COLUMNS, claimShardOf } from '@gab/release/claim-shards';
import { readReleaseRows } from '@gab/release/release-table';
import type { SiteRelation, SiteRelease } from '@gab/release/site-release';

import type { ShardAnswer } from './claim-shard-worker';
import { readOnce } from './once';
import {
  fetchClaimShard,
  fetchEntities,
  fetchGeojson,
  fetchManifest,
  fetchMapClaims,
  fetchRelations,
  fetchRelease,
  ReleaseAbsent,
  type ReleaseEntity,
} from './release-files';

// The render at the release has no document. Its base is an address that no network serves, and the
// release command answers it from the folder of the release.
const origin = (): string =>
  typeof document === 'undefined' ? 'http://release.invalid/' : document.baseURI;

const folder = (): URL => new URL(`${import.meta.env.BASE_URL}release/`, origin());

const memory = readOnce<SiteRelease>(() => fetchRelease(folder()));
const manifestMemory = readOnce<SiteManifest>(() => fetchManifest(folder()));
const entitiesMemory = readOnce<readonly ReleaseEntity[]>(() => fetchEntities(folder()));
const relationsMemory = readOnce<readonly SiteRelation[]>(() => fetchRelations(folder()));
const geojsonMemory = readOnce<string>(() => fetchGeojson(folder()));
type Rows = readonly Readonly<Record<string, string>>[];
const shards = new Map<string, Promise<Rows>>();
// Only the last entity is held: a release of one entity still holds each entity and relation row.
let about: { readonly entityId: string; readonly read: Promise<SiteRelease> } | null = null;

export const loadRelease = memory.load;

/** The release with the claims of one entity only: what the page of the entity reads. The render at
 * the release writes the page of each entity, so it reads the whole release one time instead. */
export const loadReleaseAbout = (entityId: string): Promise<SiteRelease> => {
  if (typeof document === 'undefined') return loadRelease();
  if (about?.entityId === entityId) return about.read;
  const own = { entityId, read: fetchRelease(folder(), entityId) };
  about = own;
  own.read.catch(() => {
    if (about === own) about = null;
  });
  return own.read;
};

/** The text of entities.geojson only. */
export const loadReleaseGeojson = geojsonMemory.load;

/** The rows of entities.csv only, with no claim. */
export const loadReleaseEntities = entitiesMemory.load;

/** The rows of relations.csv only, with no claim. */
export const loadReleaseRelations = relationsMemory.load;

// A worker reads the rows, so a large shard does not hold the page. A run with no worker, as a
// test in Node, reads them here.
const rowsOf = (text: string): Promise<Rows> => {
  if (typeof Worker === 'undefined')
    return Promise.resolve(readReleaseRows('claims.csv', text, CLAIM_COLUMNS));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./claim-shard-worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<ShardAnswer>) => {
      worker.terminate();
      if ('rows' in event.data) resolve(event.data.rows);
      else reject(new Error(event.data.fault));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('The claims shard cannot be read.'));
    };
    worker.postMessage(text);
  });
};

/** The rows of claims.csv that the canvas of the map draws. */
export const loadMapClaims = (): Promise<Rows> => fetchMapClaims(folder()).then(rowsOf);

/** The rows of the shard of claims.csv that holds each claim about `entityId`, held by shard. A
 * read that fails is not held, so the next selection fetches it again. */
export const loadClaimShard = (entityId: string): Promise<Rows> => {
  const path = claimShardOf(entityId);
  const held = shards.get(path);
  if (held !== undefined) return held;
  const read = fetchClaimShard(folder(), entityId).then(rowsOf);
  // A read that ends after a forget must not remove the read that came after it.
  read.catch(() => {
    if (shards.get(path) === read) shards.delete(path);
  });
  shards.set(path, read);
  return read;
};

/** Forget the release, its manifest, its entities, its relations and its claim shards, so the
 * next read fetches the files again. */
export const forgetRelease = (): void => {
  shards.clear();
  about = null;
  geojsonMemory.forget();
  memory.forget();
  manifestMemory.forget();
  entitiesMemory.forget();
  relationsMemory.forget();
};

/** The release when the site holds one, and null when it holds none. With `entityId`, only the
 * claims of that entity (`loadReleaseAbout`). A release that the site holds and cannot read still
 * stops the caller: that is a fault of the build. */
export async function loadReleaseOrNull(entityId?: string): Promise<SiteRelease | null> {
  try {
    return await (entityId === undefined ? loadRelease() : loadReleaseAbout(entityId));
  } catch (cause) {
    if (cause instanceof ReleaseAbsent) return null;
    throw cause;
  }
}

/** The manifest of the release when the site holds one, and null when it holds none. It fetches
 * only manifest.json, so a page that shows the manifest does not wait for the files of the record. */
export async function loadManifestOrNull(): Promise<SiteManifest | null> {
  try {
    return await manifestMemory.load();
  } catch (cause) {
    if (cause instanceof ReleaseAbsent) return null;
    throw cause;
  }
}
