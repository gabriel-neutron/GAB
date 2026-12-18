import { type ReactNode, useState } from 'react';
import {
  type ImageSide,
  PAIR_WINDOW_DAYS,
  pairStatus,
  type SiteImage,
} from '@gab/release/event-images';
import type { SiteEvent } from '@gab/release/event-lane';

import { cn } from '@/shared/lib/utils';

import { gapWords } from './image-gap';

const DATA = 'font-mono text-data tabular-nums';
const NOTICE =
  'These images show the site on two days. They do not show if a strike caused a change. This registry states no damage.';
const LIMITS =
  '10 m images usually cannot show the damage of a drone strike. GAB did not confirm the strike.';
const RULE =
  'GAB shows images for a strike only when it has an image before and an image after, each ' +
  'image is one acquisition with cloud under 20 percent and at most 1 percent of empty zone over ' +
  `the box of the site, each image is at most ${String(PAIR_WINDOW_DAYS)} days from the claimed ` +
  'day (the image before strictly earlier, the image after strictly later), and no image is also ' +
  'a side of another strike on the same site. The selection never uses the visible change.';
const LABELS = { before: 'Before the claimed day', after: 'After the claimed day' } as const;
const DATE = cn(DATA, 'absolute top-1 bg-surface px-1 text-foreground');
const DAY_MS = 86_400_000;

/** The strikes of a release with a pair, and the strikes held for each status. */
export interface PairCounts {
  readonly pairs: number;
  readonly held: ReadonlyMap<string, number>;
}

const isImage = (side: ImageSide | undefined): side is SiteImage =>
  side !== undefined && 'path' in side;

const srcOf = (image: SiteImage): string => `${import.meta.env.BASE_URL}release/${image.path}`;

const daysWord = (count: number): string => `${String(count)} ${count === 1 ? 'day' : 'days'}`;

/** True when the release has an image row for the event: a pair, or the status of a strike that
 * shows no image. */
export const hasImageRow = (event: SiteEvent): boolean => event.images !== undefined;

function Source({
  side,
  image,
  days,
}: {
  readonly side: 'before' | 'after';
  readonly image: SiteImage;
  readonly days: readonly string[];
}) {
  const gap = gapWords(side, image.day, days);
  return (
    <li>
      {LABELS[side]}: <span className={DATA}>{image.day}</span>
      {gap === null ? '' : `, ${gap}`}. Scene <span className={DATA}>{image.scene}</span>. Cloud
      over the box: {String(Math.round(image.cloud * 1000) / 10)} percent. 10 m for each pixel.{' '}
      {image.attribution}.
    </li>
  );
}

function Details({
  counts,
  children,
}: {
  readonly counts: PairCounts | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <details className="text-body-sm text-muted-foreground">
      <summary className="cursor-pointer text-foreground">Sources and details</summary>
      {children}
      <p className="pt-1">
        {NOTICE} {LIMITS}
      </p>
      <p className="pt-1">{RULE}</p>
      {counts === undefined ? null : (
        <>
          <p className="pt-1">
            In this release, <span className={DATA}>{String(counts.pairs)}</span> strikes show a
            pair. Strikes held for each reason:
          </p>
          <ul className="flex flex-col gap-1 pt-1">
            {[...counts.held].map(([status, count]) => (
              <li key={status}>
                {status}: <span className={DATA}>{String(count)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** One view of the site with a line that the reader moves: the image before on the left of the
 * line, the image after on the right. Two dates, the gap, and the sources behind one control. A
 * strike that fails the rule of a pair shows its status and no image. */
export function StrikeImages({
  event,
  counts,
}: {
  readonly event: SiteEvent;
  readonly counts?: PairCounts;
}) {
  const [line, setLine] = useState(50);
  if (event.images === undefined) return null;
  const status = pairStatus(event.images);
  const { before: first, after: second } = event.images;
  if (status !== null || !isImage(first) || !isImage(second))
    return (
      <div className="flex flex-col gap-1">
        <p role="status" className="text-body-sm text-foreground">
          {status}
        </p>
        <Details counts={counts} />
      </div>
    );
  const gap = Math.round((Date.parse(second.day) - Date.parse(first.day)) / DAY_MS);
  return (
    <div className="flex flex-col gap-1">
      <div className="relative aspect-square w-full overflow-hidden border border-border">
        <img
          className="absolute inset-0 size-full object-cover"
          src={srcOf(first)}
          alt={`Sentinel-2 image of the site on ${first.day}, before the claimed day`}
        />
        <img
          className="absolute inset-0 size-full object-cover"
          // The image after covers the image before on the right of the line only.
          style={{ clipPath: `inset(0 0 0 ${String(line)}%)` }}
          src={srcOf(second)}
          alt={`Sentinel-2 image of the site on ${second.day}, after the claimed day`}
        />
        <span className={cn(DATE, 'left-1')}>{first.day}</span>
        <span className={cn(DATE, 'right-1')}>{second.day}</span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
          style={{ left: `${String(line)}%` }}
        />
        <input
          type="range"
          min={0}
          max={100}
          value={line}
          onChange={(change) => setLine(Number(change.target.value))}
          aria-label="Move the line between the image before and the image after"
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
        />
        <span className="absolute right-1 bottom-1 bg-surface px-1 text-caption text-muted-foreground">
          {second.attribution}
        </span>
      </div>
      <p className="text-body-sm text-muted-foreground">
        Images of <span className={DATA}>{first.day}</span> and{' '}
        <span className={DATA}>{second.day}</span>, {daysWord(gap)} apart.
      </p>
      <Details counts={counts}>
        <ul className="flex flex-col gap-1 pt-1">
          <Source side="before" image={first} days={event.days} />
          <Source side="after" image={second} days={event.days} />
        </ul>
      </Details>
    </div>
  );
}
