import { createHash } from 'node:crypto';

import {
  EVENT_IMAGE_COLUMNS,
  EVENT_IMAGES_FILE,
  IMAGE_PATH,
  imagePathOf,
} from '@gab/release/event-images';

import type { ReleaseFile } from './csv-export.ts';
import { csvFile } from './csv-file.ts';
import type { ReleaseRecord } from './release-record.ts';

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
  'One row for each side of a strike: the nearest scene before and after the claimed day, within 15 days, with cloud under 20 percent over the box of the site.',
  'image_path is the copy of the image in this release. A row with no image gives in tried the scenes that were tried.',
  'An image shows the site on one day. It does not show if a strike caused a change, and this registry states no damage from it.',
].join('\n');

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
export const readEventImages = async (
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
