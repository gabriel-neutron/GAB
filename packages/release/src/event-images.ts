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

// The rule of a pair. It was decided before the check, and it is the
// same for each strike. It never reads the visible change.

/** The most days between an image and the claimed day (or days). */
export const PAIR_WINDOW_DAYS = 7;

/** The start of the status of a strike that shows no image. */
export const NO_VALID_PAIR = 'No valid pair';

/** Each reason why a strike shows no image, in the order of the check. */
export const HELD_REASONS = [
  'the claimed day is not a full day',
  'no clear image before or after',
  'no clear image before',
  'no clear image after',
  'an image is not strictly before or after the claimed day',
  `an image is more than ${String(PAIR_WINDOW_DAYS)} days from the claimed day`,
  'an image is also a side of another strike',
] as const;

export type HeldReason = (typeof HELD_REASONS)[number];

/** One side of a strike for the rule: its image (a document) and the day of its scene. */
export interface PairSide {
  readonly image: string;
  readonly day: string;
}

/** One strike for the rule. A side with no image is absent. */
export interface PairStrike {
  readonly id: string;
  readonly days: readonly string[];
  readonly before?: PairSide;
  readonly after?: PairSide;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const reasonOf = (one: PairStrike, uses: ReadonlyMap<string, number>): HeldReason | null => {
  const [day, both, before, after, side, far, shared] = HELD_REASONS;
  // The stored days can be in any order: the span runs from the earliest to the latest.
  const sorted = [...one.days].sort();
  const first = sorted.at(0);
  const last = sorted.at(-1);
  if (!isDay(first) || !isDay(last)) return day;
  if (one.before === undefined && one.after === undefined) return both;
  if (one.before === undefined) return before;
  if (one.after === undefined) return after;
  const early = daysBetween(one.before.day, first);
  const late = daysBetween(last, one.after.day);
  if (!(early >= 1 && late >= 1)) return side;
  if (early > PAIR_WINDOW_DAYS || late > PAIR_WINDOW_DAYS) return far;
  if ((uses.get(one.before.image) ?? 0) > 1 || (uses.get(one.after.image) ?? 0) > 1) return shared;
  return null;
};

/** The reason why each strike shows no image, by the identifier of the event. A strike with a
 * valid pair has no entry. An image counts as shared when two strikes use it: an image is the box
 * of one site, so the other strike is on the same site. */
export const heldStrikes = (strikes: readonly PairStrike[]): ReadonlyMap<string, HeldReason> => {
  const uses = new Map<string, number>();
  for (const one of strikes) {
    const images = new Set([one.before?.image, one.after?.image]);
    for (const image of images)
      if (image !== undefined) uses.set(image, (uses.get(image) ?? 0) + 1);
  }
  const held = new Map<string, HeldReason>();
  for (const one of strikes) {
    const reason = reasonOf(one, uses);
    if (reason !== null) held.set(one.id, reason);
  }
  return held;
};

/** The status of a strike that shows no image. */
export const statusOf = (reason: string): string => `${NO_VALID_PAIR}: ${reason}`;

const isSiteImage = (side: ImageSide | undefined): side is SiteImage =>
  side !== undefined && 'path' in side;

/** The status of a strike in a release: null when it shows a pair, else "No valid pair: <reason>".
 * A release written before the rule has no status in its rows, so a side with no image gives the
 * reason. */
export const pairStatus = (images: EventImages): string | null => {
  const { before, after } = images;
  if (isSiteImage(before) && isSiteImage(after)) return null;
  for (const side of [before, after])
    if (side !== undefined && 'tried' in side && side.tried.startsWith(`${NO_VALID_PAIR}: `))
      return side.tried;
  const [, both, early, late] = HELD_REASONS;
  return statusOf(isSiteImage(before) ? late : isSiteImage(after) ? early : both);
};

/** The number of strikes with a pair, and of the strikes held for each status. */
export const pairCounts = (
  all: Iterable<EventImages>,
): { readonly pairs: number; readonly held: ReadonlyMap<string, number> } => {
  let pairs = 0;
  const held = new Map<string, number>();
  for (const images of all) {
    const status = pairStatus(images);
    if (status === null) pairs += 1;
    else held.set(status, (held.get(status) ?? 0) + 1);
  }
  return { pairs, held };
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
