import type { ImageSide, SiteImage } from '@gab/release/event-images';
import type { SiteEvent } from '@gab/release/event-lane';

import { gapWords } from './image-gap';
const DATA = 'font-mono text-data tabular-nums';

const NOTICE =
  'These images show the site on two days. They do not show if a strike caused a change. This registry states no damage.';
const WINDOW =
  'Each image is the nearest Sentinel-2 scene within 15 days of the claimed day, with cloud under 20 percent over the box of the site.';
const NO_SCENE =
  'No clear Sentinel-2 scene within 15 days before or after the claimed day, with cloud under 20 percent.';
const ONE_SIDE = 'No clear scene within 15 days on the other side.';
const LABELS = { before: 'Before the claimed day', after: 'After the claimed day' } as const;

const isImage = (side: ImageSide | undefined): side is SiteImage =>
  side !== undefined && 'path' in side;

function SceneFigure({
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
    <figure className={side === 'before' ? 'col-start-1' : 'col-start-2'}>
      <img
        className="aspect-square w-full border border-border object-contain"
        src={`${import.meta.env.BASE_URL}release/${image.path}`}
        alt={`Sentinel-2 image of the site on ${image.day}`}
        loading="lazy"
      />
      <figcaption className="flex flex-col pt-1 text-body-sm text-muted-foreground">
        <span className="text-foreground">{LABELS[side]}</span>
        <span>
          <span className={DATA}>{image.day}</span>
          {gap === null ? '' : `, ${gap}`}.
        </span>
        <span className="break-words min-w-0">
          Scene <span className={DATA}>{image.scene}</span>.
        </span>
        <span>
          Cloud over the box: {String(Math.round(image.cloud * 1000) / 10)} percent. 10 m for each
          pixel.
        </span>
        <span>{image.attribution}.</span>
      </figcaption>
    </figure>
  );
}

/** The Sentinel-2 image before and the image after the claimed day of one event, side by side.
 * The images state no damage, and the panel says so. */
export function StrikeImages({ event }: { readonly event: SiteEvent }) {
  if (event.images === undefined) return null;
  const { before, after } = event.images;
  if (!isImage(before) && !isImage(after))
    return <p className="max-w-prose text-muted-foreground">{NO_SCENE}</p>;
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        {isImage(before) ? <SceneFigure side="before" image={before} days={event.days} /> : null}
        {isImage(after) ? <SceneFigure side="after" image={after} days={event.days} /> : null}
      </div>
      {isImage(before) && isImage(after) ? null : (
        <p className="text-muted-foreground">{ONE_SIDE}</p>
      )}
      <p className="text-muted-foreground">
        {NOTICE} {WINDOW}
      </p>
    </div>
  );
}
