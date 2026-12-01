import { use, useState } from 'react';
import { X } from 'lucide-react';
import { pairCounts } from '@gab/release/event-images';
import { eventsAt } from '@gab/release/event-lane';
import type { SiteRelease } from '@gab/release/site-release';

import { cn } from '@/shared/lib/utils';

import { hasImageRow, StrikeImages } from './strike-images';

export interface StrikePopUpProps {
  /** The selected entity of the map. */
  readonly siteId: string;
  /** The release, null when the application reads no release, or the fault of its read. */
  readonly read: Promise<SiteRelease | Error | null>;
  readonly onClose: () => void;
}

// The bottom stays clear by 2.5rem, so the pop-up never covers the credit of the ground.
const FRAME =
  'absolute bottom-10 left-2 z-20 w-[min(24rem,calc(100%-1rem))] border border-border bg-surface p-2 shadow-md';

const CONTROL = cn(
  'flex h-6 items-center gap-1 rounded-sm border border-input px-2 text-data',
  'transition-colors duration-100 hover:bg-surface-secondary hover:text-foreground',
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
);

/** The Sentinel-2 images before and after each claimed strike on the selected site, over the map.
 * A site with no strike that has an image row shows no pop-up. */
export function StrikePopUp({ siteId, read, onClose }: StrikePopUpProps) {
  const release = use(read);
  const [chosen, setChosen] = useState<string | null>(null);
  if (release instanceof Error)
    return (
      <p role="status" className={cn(FRAME, 'max-w-sm')}>
        {`The satellite images cannot be read: ${release.message}`}
      </p>
    );
  const strikes = release === null ? [] : eventsAt(release, siteId).filter(hasImageRow);
  const counts = release === null ? undefined : pairCounts(release.imagesOfEvent.values());
  const shown = strikes.find((one) => one.id === chosen) ?? strikes.at(-1);
  if (shown === undefined) return null;
  return (
    <section
      aria-label="Satellite images of a claimed strike"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className={cn(FRAME, 'flex max-h-[calc(100%-3rem)] flex-col gap-2 overflow-y-auto')}
    >
      <div className="flex items-start justify-between gap-2">
        <div role="group" aria-label="Claimed strike" className="flex flex-wrap gap-1">
          {(strikes.length > 1 ? strikes : []).map((one) => (
            <button
              key={one.id}
              type="button"
              aria-pressed={one.id === shown.id}
              onClick={() => setChosen(one.id)}
              className={cn(CONTROL, one.id === shown.id && 'bg-surface-secondary text-foreground')}
            >
              {one.days.length === 0 ? 'No day stored' : one.days.join(' to ')}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className={CONTROL} aria-label="Close the images">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <StrikeImages key={shown.id} event={shown} {...(counts === undefined ? {} : { counts })} />
    </section>
  );
}
