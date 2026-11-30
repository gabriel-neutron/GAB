import { use, useState } from 'react';
import { X } from 'lucide-react';
import { eventsAt } from '@gab/release/event-lane';
import type { SiteRelease } from '@gab/release/site-release';

import { cn } from '@/shared/lib/utils';

import { StrikeImages } from './strike-images';

export interface StrikePopUpProps {
  /** The selected entity of the map. */
  readonly siteId: string;
  /** The release, or null when the application reads no release. */
  readonly read: Promise<SiteRelease | null>;
  readonly onClose: () => void;
}

const CONTROL = cn(
  'flex h-6 items-center gap-1 rounded-sm border border-input px-2 text-data',
  'transition-colors duration-100 hover:bg-surface-secondary hover:text-foreground',
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
);

/** The Sentinel-2 images before and after each claimed strike on the selected site, over the map.
 * A site with no strike that has an image row shows no pop-up. */
export function StrikePopUp({ siteId, read, onClose }: StrikePopUpProps) {
  const release = use(read);
  const strikes =
    release === null ? [] : eventsAt(release, siteId).filter((one) => one.images !== undefined);
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = strikes.find((one) => one.id === chosen) ?? strikes.at(-1);
  if (shown === undefined) return null;
  return (
    <section
      aria-label="Satellite images of the claimed strikes"
      className="absolute bottom-2 left-2 z-20 flex max-h-[calc(100%-1rem)] w-[min(36rem,calc(100%-1rem))] flex-col gap-2 overflow-y-auto border border-border bg-surface p-2 shadow-md"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-body font-medium">Satellite images of the claimed strikes</h2>
        <button type="button" onClick={onClose} className={CONTROL} aria-label="Close the images">
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {strikes.length > 1 ? (
        <div role="group" aria-label="Claimed strike" className="flex flex-wrap gap-1">
          {strikes.map((one) => (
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
      ) : null}
      <p className="text-muted-foreground">
        {shown.days.length === 0 ? 'No day stored' : `Day: ${shown.days.join(' to ')}`}.{' '}
        {shown.actor === null ? 'No actor stored' : `Claimed by ${shown.actor.label}`}.
      </p>
      <StrikeImages event={shown} />
    </section>
  );
}
