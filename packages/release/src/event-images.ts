import { isDay } from '@gab/proposal/day';

import { readReleaseRows } from './release-table.ts';
import { SiteReleaseFault } from './site-release-fault.ts';

/** The file of a release that links each claimed strike to its Sentinel-2 images. A release
 * written before the images has no such file. */
export const EVENT_IMAGES_FILE = 'event-images.csv';

export const EVENT_IMAGE_COLUMNS = [
  'event_id',
  'side',
  'image_path',
  'scene_day',
  'scene_id',
  'cloud',
  'attribution',
  'tried',
] as const;

/** The path of the copy of one stored image in a release folder. */
export const imagePathOf = (documentId: string): string => `images/${documentId}.jpg`;

/** The form of an image path. The site serves only a path of this form. */
export const IMAGE_PATH = /^images\/[\w-]+\.jpg$/u;

/** One image of one side of a strike, as the release stores it. */
export interface SiteImage {
  readonly path: string;
  readonly day: string;
  readonly scene: string;
  /** The share of cloud over the box, from 0 to 1. */
  readonly cloud: number;
  readonly attribution: string;
}

/** One side of a strike: its image, or the note that says which scenes were tried. */
export type ImageSide = SiteImage | { readonly tried: string };

/** The two sides of a strike. A side is absent when its image is no longer stored. */
export interface EventImages {
  readonly before?: ImageSide;
  readonly after?: ImageSide;
}

const sideOf = (row: Readonly<Record<string, string>>): ImageSide => {
  const path = row['image_path'] ?? '';
  if (path === '') {
    const tried = row['tried'] ?? '';
    if (tried === '') throw new SiteReleaseFault(`${EVENT_IMAGES_FILE}: a row has no image`);
    return { tried };
  }
  const day = row['scene_day'] ?? '';
  const cloud = Number(row['cloud']);
  if (!IMAGE_PATH.test(path) || !isDay(day) || row['cloud'] === '' || !(cloud >= 0 && cloud <= 1))
    throw new SiteReleaseFault(`${EVENT_IMAGES_FILE}: the image ${path} is not readable`);
  return {
    path,
    day,
    scene: row['scene_id'] ?? '',
    cloud,
    attribution: row['attribution'] ?? '',
  };
};

/** The images of each strike, by the identifier of the event. */
export const readEventImages = (text: string): ReadonlyMap<string, EventImages> => {
  const found = new Map<string, EventImages>();
  for (const row of readReleaseRows(EVENT_IMAGES_FILE, text, EVENT_IMAGE_COLUMNS)) {
    const id = row['event_id'] ?? '';
    const side = row['side'];
    if (side !== 'before' && side !== 'after')
      throw new SiteReleaseFault(`${EVENT_IMAGES_FILE}: "${side ?? ''}" is not a side`);
    found.set(id, { ...found.get(id), [side]: sideOf(row) });
  }
  return found;
};
