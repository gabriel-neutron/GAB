// The release that the application was built with, read once and held.

import type { SiteManifest } from '@gab/release/site-manifest';
import type { SiteRelease } from '@gab/release/site-release';

import { readOnce } from './once';
import {
  fetchEntities,
  fetchManifest,
  fetchRelations,
  fetchRelease,
  ReleaseAbsent,
  type ReleaseEntity,
  type ReleaseRelation,
} from './release-files';

// The render at the release has no document. Its base is an address that no network serves, and the
// release command answers it from the folder of the release.
const origin = (): string =>
  typeof document === 'undefined' ? 'http://release.invalid/' : document.baseURI;

const folder = (): URL => new URL(`${import.meta.env.BASE_URL}release/`, origin());

const memory = readOnce<SiteRelease>(() => fetchRelease(folder()));
const manifestMemory = readOnce<SiteManifest>(() => fetchManifest(folder()));
const entitiesMemory = readOnce<readonly ReleaseEntity[]>(() => fetchEntities(folder()));
const relationsMemory = readOnce<readonly ReleaseRelation[]>(() => fetchRelations(folder()));

export const loadRelease = memory.load;

/** The rows of entities.csv only, with no claim. */
export const loadReleaseEntities = entitiesMemory.load;

/** The rows of relations.csv only, with no claim. */
export const loadReleaseRelations = relationsMemory.load;

/** Forget the release, its manifest, its entities and its relations, so the next read fetches
 * the files again. */
export const forgetRelease = (): void => {
  memory.forget();
  manifestMemory.forget();
  entitiesMemory.forget();
  relationsMemory.forget();
};

/** The release when the site holds one, and null when it holds none. A release that the site
 * holds and cannot read still stops the caller: that is a fault of the build. */
export async function loadReleaseOrNull(): Promise<SiteRelease | null> {
  try {
    return await loadRelease();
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
