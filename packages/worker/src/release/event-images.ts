import { createHash } from 'node:crypto';

import { EVENT_DAYS } from '@gab/proposal/event-keys';
import {
  EVENT_IMAGE_COLUMNS,
  EVENT_IMAGES_FILE,
  heldStrikes,
  IMAGE_PATH,
  imagePathOf,
  NO_VALID_PAIR,
  PAIR_WINDOW_DAYS,
  type PairStrike,
  statusOf,
} from '@gab/release/event-images';
import { elementsOf } from '@gab/release/value-elements';

import type { ReleaseFile } from './csv-export.ts';
import { csvFile } from './csv-file.ts';
import type { ReleaseClaim, ReleaseEventImage, ReleaseRecord } from './release-record.ts';

// Origin of the number: decided, not measured. One image of a box of 5 km is about 500 by 500
// pixels, under 200 kB as a JPEG. The record holds some hundreds of claimed strikes, so two images
// for each of 500 strikes stay under this cap. A larger total stops the release, so a change of
// the box or of the format cannot grow the site and its archive in silence.
export const MAX_IMAGE_TOTAL_BYTES = 200 * 1024 * 1024;

/** The images of the strikes stop the release: an image does not match its stored hash, or the
 * total is above the cap. */
export class EventImageFault extends Error {}

/** One image that a release copies, at its path in the release folder. */
export interface ReleaseImage {
  readonly path: string;
  readonly bytes: Uint8Array;
}

const NOTE = [
  'Sentinel-2 images of the claimed strikes.',
  'One row for each side of a strike: the nearest scene before and after the claimed day, with cloud under 20 percent and at most 1 percent of empty zone over the box of the site. Each image is one acquisition.',
  `A strike shows images only when it has an image before and an image after, each image is at most ${String(PAIR_WINDOW_DAYS)} days from the claimed day (the image before strictly earlier, the image after strictly later), and no image is also a side of another strike on the same site. The selection never uses the visible change.`,
  `image_path is the copy of the image in this release. A strike that fails the rule has no image, and tried gives its status "${NO_VALID_PAIR}: <reason>".`,
  'An image shows the site on one day. 10 m images usually cannot show the damage of a drone strike. GAB did not confirm the strike, and this registry states no damage from an image.',
].join('\n');

const daysOf = (value: unknown): readonly string[] =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === 'string')
    : typeof value === 'string'
      ? elementsOf(value)
      : [];

/** The rows of the event images after the rule of a pair: each side of a strike that fails the
 * rule becomes a row with no image and the status "No valid pair: <reason>" in tried. */
export const applyPairRule = (
  rows: readonly ReleaseEventImage[],
  claims: readonly ReleaseClaim[],
): ReleaseEventImage[] => {
  const days = new Map<string, readonly string[]>();
  for (const claim of claims)
    if (claim.subject_kind === 'entity' && claim.attribute === EVENT_DAYS)
      days.set(claim.subject_id, daysOf(claim.value));
  const strikes = new Map<string, PairStrike>();
  for (const row of rows) {
    const strike = strikes.get(row.event_id) ?? {
      id: row.event_id,
      days: days.get(row.event_id) ?? [],
    };
    strikes.set(
      row.event_id,
      row.document_id === null || row.scene_day === null
        ? strike
        : { ...strike, [row.side]: { image: row.document_id, day: row.scene_day } },
    );
  }
  const held = heldStrikes([...strikes.values()]);
  const miss = (event_id: string, side: 'before' | 'after', reason: string) => ({
    event_id,
    side,
    document_id: null,
    s3_key: null,
    sha256: null,
    scene_id: null,
    scene_day: null,
    cloud: null,
    attribution: null,
    tried: statusOf(reason),
  });
  return [...strikes.keys()].flatMap((id) => {
    const reason = held.get(id);
    return reason === undefined
      ? rows.filter((one) => one.event_id === id)
      : [miss(id, 'before', reason), miss(id, 'after', reason)];
  });
};

/** The file that links each claimed strike to its images. */
export const eventImagesExport = (record: ReleaseRecord, preamble: string): ReleaseFile => ({
  path: EVENT_IMAGES_FILE,
  text: csvFile(
    `${preamble}\n\n${NOTE}`,
    EVENT_IMAGE_COLUMNS,
    (record.eventImages ?? []).map((one) => [
      one.event_id,
      one.side,
      one.document_id === null ? '' : imagePathOf(one.document_id),
      one.scene_day ?? '',
      one.scene_id ?? '',
      one.cloud === null ? '' : String(one.cloud),
      one.attribution ?? '',
      one.tried ?? '',
    ]),
  ),
});

/** Reads the bytes of each image that the record links, once for each document. An image that
 * does not match its stored hash, or a total above `cap`, stops the release before a file is
 * written. */
export const readImageBytes = async (
  record: ReleaseRecord,
  read: (key: string) => Promise<Uint8Array>,
  cap = MAX_IMAGE_TOTAL_BYTES,
): Promise<readonly ReleaseImage[]> => {
  const images = new Map<string, ReleaseImage>();
  let total = 0;
  for (const one of record.eventImages ?? []) {
    if (one.document_id === null) continue;
    const path = imagePathOf(one.document_id);
    if (images.has(path)) continue;
    if (!IMAGE_PATH.test(path) || one.s3_key === null || one.sha256 === null)
      throw new EventImageFault(`The image ${one.document_id} of a strike has no stored file.`);
    const bytes = await read(one.s3_key);
    if (createHash('sha256').update(bytes).digest('hex') !== one.sha256)
      throw new EventImageFault(`The image ${one.document_id} does not match its stored hash.`);
    total += bytes.length;
    if (total > cap)
      throw new EventImageFault(
        `The images of the strikes are above ${String(cap)} bytes, so the release stops.`,
      );
    images.set(path, { path, bytes });
  }
  return [...images.values()];
};
