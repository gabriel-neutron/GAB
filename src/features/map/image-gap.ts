import { isDay } from '@gab/proposal/day';

const DAY_MS = 86_400_000;

const between = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const days = (count: number): string => `${String(count)} ${count === 1 ? 'day' : 'days'}`;

/** The gap in days between the day of an image and the claimed day, in words. A claim with more
 * than one stored day, as a night, gives the gap at least and at most. Null when the stored days
 * are not full days, or when the image is on the wrong side of the claimed day. */
export const gapWords = (
  side: 'before' | 'after',
  imageDay: string,
  stored: readonly string[],
): string | null => {
  const first = stored.at(0);
  const last = stored.at(-1);
  if (!isDay(first) || !isDay(last) || !isDay(imageDay)) return null;
  const near = side === 'before' ? between(imageDay, first) : between(last, imageDay);
  const far = side === 'before' ? between(imageDay, last) : between(first, imageDay);
  // The CSV of a release is not trusted: an image on the wrong side of the claimed day gives no gap.
  if (near < 0 || far < 0) return null;
  return near === far
    ? `${days(near)} ${side} the claimed day`
    : `at least ${days(near)} and at most ${days(far)} ${side} the claimed days`;
};
