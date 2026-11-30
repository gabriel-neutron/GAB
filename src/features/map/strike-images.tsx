import { useState } from 'react';
import type { ImageSide, SiteImage } from '@gab/release/event-images';
import type { SiteEvent } from '@gab/release/event-lane';

import { cn } from '@/shared/lib/utils';

import { gapWords } from './image-gap';

const DATA = 'font-mono text-data tabular-nums';
const NOTICE =
  'These images show the site on two days. They do not show if a strike caused a change. This registry states no damage.';
const WINDOW =
  'Each image is the nearest Sentinel-2 scene within 15 days of the claimed day, with cloud under 20 percent over the box of the site.';
const ONE_SIDE = 'No clear scene within 15 days on the other side.';
const LABELS = { before: 'Before the claimed day', after: 'After the claimed day' } as const;
const DATE = cn(DATA, 'absolute top-1 bg-surface px-1 text-foreground');

const isImage = (side: ImageSide | undefined): side is SiteImage =>
  side !== undefined && 'path' in side;

const srcOf = (image: SiteImage): string => `${import.meta.env.BASE_URL}release/${image.path}`;

/** True when the event has at least one image to show. */
export const hasImage = (event: SiteEvent): boolean =>
  event.images !== undefined && (isImage(event.images.before) || isImage(event.images.after));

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

/** One view of the site with a line that the reader moves: the image before on the left of the
 * line, the image after on the right. Two dates, and the sources behind one control. */
export function StrikeImages({ event }: { readonly event: SiteEvent }) {
  const [line, setLine] = useState(50);
  if (event.images === undefined) return null;
  const { before, after } = event.images;
  const first = isImage(before) ? before : null;
  const second = isImage(after) ? after : null;
  if (first === null && second === null) return null;
  const credit = (second ?? first)?.attribution;
  return (
    <div className="flex flex-col gap-1">
      <div className="relative aspect-square w-full overflow-hidden border border-border">
        {first === null ? null : (
          <img
            className="absolute inset-0 size-full object-cover"
            src={srcOf(first)}
            alt={`Sentinel-2 image of the site on ${first.day}, before the claimed day`}
          />
        )}
        {second === null ? null : (
          <img
            className="absolute inset-0 size-full object-cover"
            // The image after covers the image before on the right of the line only.
            style={first === null ? undefined : { clipPath: `inset(0 0 0 ${String(line)}%)` }}
            src={srcOf(second)}
            alt={`Sentinel-2 image of the site on ${second.day}, after the claimed day`}
          />
        )}
        {first === null ? null : <span className={cn(DATE, 'left-1')}>{first.day}</span>}
        {second === null ? null : <span className={cn(DATE, 'right-1')}>{second.day}</span>}
        {first !== null && second !== null ? (
          <>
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
          </>
        ) : null}
        {credit === undefined ? null : (
          <span className="absolute right-1 bottom-1 bg-surface px-1 text-caption text-muted-foreground">
            {credit}
          </span>
        )}
      </div>
      <details className="text-body-sm text-muted-foreground">
        <summary className="cursor-pointer text-foreground">Sources and details</summary>
        <ul className="flex flex-col gap-1 pt-1">
          {first === null ? null : <Source side="before" image={first} days={event.days} />}
          {second === null ? null : <Source side="after" image={second} days={event.days} />}
        </ul>
        {first === null || second === null ? <p className="pt-1">{ONE_SIDE}</p> : null}
        <p className="pt-1">
          {NOTICE} {WINDOW}
        </p>
      </details>
    </div>
  );
}
