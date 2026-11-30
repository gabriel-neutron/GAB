import { Check, ChevronDown, ChevronUp } from 'lucide-react';

import { cn } from '@/shared/lib/utils';
import { PHONE_BAR_BUTTON } from '@/shared/phone-bar';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

import { legendOf, type GreyCounts } from './legend';
import { VARIANTS, variantOf, type VariantId } from './variants';
import { lookOf } from './relation-families';
import { PRESETS, type Hops, type PresetId } from './presets';
import type { ShownCounts, ShownOfTotal } from './shown-counts';

const CAPTION = 'text-caption tracking-caps text-label uppercase';

const of = (part: ShownOfTotal, noun: string): string =>
  part.shown === part.total
    ? `${String(part.total)} ${noun}`
    : `${String(part.shown)} of ${String(part.total)} ${noun}`;

/** The status bar at the top left of the canvas. */
export function StatusBar({
  counts,
  dust,
}: {
  readonly counts: ShownCounts;
  readonly dust: number;
}) {
  return (
    <p
      role="status"
      // On a phone the line stops before the layout button at the top right, and wraps.
      className={cn(
        'absolute top-2 left-2 z-10 bg-background px-1 font-mono max-md:right-40',
        CAPTION,
      )}
    >
      {of(counts.entities, 'entities')} · {of(counts.relations, 'relations')}
      {dust === 0 ? null : ` · ${String(dust)} faint: fewer than 3 links`}
    </p>
  );
}

interface LegendProps {
  readonly counts: ShownCounts;
  readonly greys: GreyCounts;
}

/** The dash of a family as an SVG `stroke-dasharray`: none for a solid line. */
const dashArray = (dash: readonly [number, number, number, number]): string | undefined =>
  dash[1] === 0 ? undefined : (dash[2] === 0 ? dash.slice(0, 2) : dash).join(' ');

/** The legend at the bottom left: the families in view, and the two greys of a node. The rail
 * names the entity types, so the legend does not name them again. */
export function Legend({ counts, greys }: LegendProps) {
  const { families } = legendOf(counts);
  const greyRows = [
    {
      key: 'isolate',
      label: 'No relation',
      hue: 'var(--relation-ownership)',
      count: greys.isolates,
    },
    { key: 'unplaced', label: 'No place', hue: 'var(--entity-unknown)', count: greys.unplaced },
  ].filter(({ count }) => count > 0);
  if (families.length === 0 && greyRows.length === 0) return null;
  return (
    <div
      className={cn(
        'absolute bottom-2 left-2 z-10 hidden w-52 flex-col gap-2 rounded-sm border border-border',
        'bg-surface p-2 text-data md:flex',
      )}
    >
      <ul aria-label="Relation families" className="flex flex-col gap-1">
        {families.map(({ key, count }) => {
          const { label, dash } = lookOf(key);
          return (
            <li key={key} className="flex items-center gap-2">
              <svg aria-hidden="true" width="14" height="2" className="shrink-0">
                <line
                  x1="0"
                  y1="1"
                  x2="14"
                  y2="1"
                  stroke={`var(--relation-${key})`}
                  strokeWidth="1.5"
                  strokeDasharray={dashArray(dash)}
                />
              </svg>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="font-mono tabular-nums">{count}</span>
            </li>
          );
        })}
      </ul>
      {greyRows.length === 0 ? null : (
        <ul
          aria-label="Grey nodes"
          className={cn(
            'flex flex-col gap-1',
            families.length === 0 ? null : 'border-t border-border pt-2',
          )}
        >
          {greyRows.map(({ key, label, hue, count }) => (
            <li key={key} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: hue }}
              />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="font-mono tabular-nums">{count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ZOOM_BUTTON = cn(
  'flex size-8 items-center justify-center rounded-sm border border-border bg-surface',
  'text-body-sm text-foreground transition-colors duration-100 hover:bg-surface-secondary',
  'outline-none focus-visible:ring-2 focus-visible:ring-ring',
);

/** The zoom buttons at the bottom right. */
export function ZoomButtons({ onZoom }: { readonly onZoom: (direction: 'in' | 'out') => void }) {
  return (
    <div className="absolute right-2 bottom-2 z-10 flex flex-col gap-1">
      <button
        type="button"
        aria-label="Zoom in"
        className={ZOOM_BUTTON}
        onClick={() => {
          onZoom('in');
        }}
      >
        +
      </button>
      <button
        type="button"
        aria-label="Zoom out"
        className={ZOOM_BUTTON}
        onClick={() => {
          onZoom('out');
        }}
      >
        −
      </button>
    </div>
  );
}

const BUTTON =
  'px-3 py-1.5 text-data focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1';

/** What the view in force draws, in one sentence, and how many separate groups it makes. */
const captionOf = (view: ViewState): string => {
  if (view.preset === 'neighbourhood' && view.anchor !== null) {
    const steps =
      view.hops === 1
        ? 'each relation it has'
        : 'each relation it has, and one more step through the operational links';
    return `The neighbourhood of ${view.anchor.label}: ${steps}.`;
  }
  const reading = PRESETS.find(({ id }) => id === view.preset)?.reading ?? '';
  if (view.groups === 0) return `${reading}. The record holds no entity for this view.`;
  return view.groups === null || view.preset === 'neighbourhood'
    ? `${reading}.`
    : `${reading}. The record links them in ${String(view.groups)} separate groups.`;
};

interface ViewState {
  readonly preset: PresetId;
  readonly anchor: { readonly id: string; readonly label: string } | null;
  readonly hops: Hops;
  readonly groups: number | null;
}

/** The views at the top left of the canvas. Each draws the entities that one question needs. */
export function PresetSwitch({
  view,
  entitySelected,
  onPick,
  onHops,
}: {
  readonly view: ViewState;
  /** The neighbourhood opens on the selected entity, so it needs one. */
  readonly entitySelected: boolean;
  readonly onPick: (id: PresetId) => void;
  readonly onHops: (hops: Hops) => void;
}) {
  return (
    // The status line wraps to three lines on a phone, so the switch stands lower there.
    <div className="absolute top-16 left-2 z-10 flex max-w-[calc(100%-1rem)] flex-col gap-1 md:top-8 md:max-w-md">
      <div
        role="group"
        aria-label="View"
        className="flex flex-wrap border border-border bg-surface"
      >
        {PRESETS.map(({ id, label, reading }) => (
          <button
            key={id}
            type="button"
            title={reading}
            aria-label={`${label}: ${reading}`}
            aria-pressed={id === view.preset}
            disabled={id === 'neighbourhood' && !entitySelected && view.preset !== id}
            onClick={() => {
              onPick(id);
            }}
            className={cn(
              BUTTON,
              'disabled:text-muted-foreground disabled:opacity-60',
              id === view.preset
                ? 'bg-muted text-foreground underline underline-offset-4'
                : 'text-label',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="bg-background px-1 text-data text-foreground">
        {captionOf(view)}{' '}
        {view.preset === 'neighbourhood' && view.anchor !== null ? (
          <button
            type="button"
            aria-pressed={view.hops === 2}
            onClick={() => {
              onHops(view.hops === 1 ? 2 : 1);
            }}
            className={cn(BUTTON, 'border border-input bg-surface px-2 py-0.5 text-foreground')}
          >
            {view.hops === 1 ? 'Add a second step' : 'One step only'}
          </button>
        ) : null}
      </p>
    </div>
  );
}

/** The layouts at the top right of the canvas, behind one button that names the layout in force.
 * The default view shows only this button, so the four layouts do not crowd the canvas. */
export function VariantSwitch({
  current,
  onPick,
}: {
  readonly current: VariantId;
  readonly onPick: (id: VariantId) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          'absolute top-2 right-2 z-10 flex items-center gap-1 border border-border bg-surface',
          'px-3 py-1.5 text-data text-foreground transition-colors duration-100 hover:bg-muted',
          'outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        {/* On a phone the word goes to a screen reader only, so the count line keeps its room. */}
        <span className="max-md:sr-only">Layout: </span>
        {variantOf(current).label}
        <ChevronDown aria-hidden="true" className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Layout" className="flex w-72 flex-col p-1">
        <div role="group" aria-label="Layouts" className="flex flex-col">
          {VARIANTS.map(({ id, label, reading }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === current}
              onClick={() => {
                onPick(id);
              }}
              className={cn(
                'flex w-full flex-col gap-0.5 px-2 py-1.5 text-left transition-colors duration-100',
                'outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                id === current ? 'bg-muted' : null,
              )}
            >
              <span className={cn('text-data', id === current ? 'text-foreground' : 'text-label')}>
                {label}
              </span>
              <span className="text-caption text-muted-foreground">{reading}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** What the reader asks of the view menu of a phone. */
export type ViewAct =
  | { readonly kind: 'preset'; readonly id: PresetId }
  | { readonly kind: 'hops'; readonly hops: Hops }
  | { readonly kind: 'variant'; readonly id: VariantId };

const MENU_ROW = cn(
  'flex min-h-11 w-full items-center gap-2 px-2 py-1.5 text-left',
  'transition-colors duration-100 hover:bg-muted aria-pressed:bg-muted disabled:opacity-60',
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring',
);

/** The view and the layout on a phone, behind one button of the phone bar. The menu holds the
 * counts and the sentence of the view, which the wide screen shows over the canvas. */
export function ViewMenu({
  view,
  entitySelected,
  onAct,
}: {
  readonly view: ViewState & {
    readonly counts: ShownCounts;
    readonly dust: number;
    readonly variant: VariantId;
  };
  readonly entitySelected: boolean;
  readonly onAct: (act: ViewAct) => void;
}) {
  const label = PRESETS.find(({ id }) => id === view.preset)?.label ?? '';
  return (
    <Popover>
      <PopoverTrigger className={PHONE_BAR_BUTTON}>
        <span className="truncate">{label}</span>
        <ChevronUp aria-hidden="true" className="size-3.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        sideOffset={8}
        aria-label="View"
        className="flex max-h-[70svh] w-[calc(100vw-1.5rem)] flex-col overflow-y-auto p-1"
      >
        <p role="status" className={cn(CAPTION, 'px-2 py-1.5 font-mono')}>
          {of(view.counts.entities, 'entities')} · {of(view.counts.relations, 'relations')}
          {view.dust === 0 ? null : ` · ${String(view.dust)} faint: fewer than 3 links`}
        </p>
        {view.preset === 'neighbourhood' && view.anchor !== null ? (
          // The one view whose sentence names more than its line in the list: the entity.
          <p className="px-2 pb-2 text-data text-foreground">{captionOf(view)}</p>
        ) : null}
        {view.preset === 'neighbourhood' && view.anchor !== null ? (
          <button
            type="button"
            aria-pressed={view.hops === 2}
            className={MENU_ROW}
            onClick={() => {
              onAct({ kind: 'hops', hops: view.hops === 1 ? 2 : 1 });
            }}
          >
            <span className="text-data text-foreground">Add a second step</span>
          </button>
        ) : null}
        <div role="group" aria-label="Views" className="border-t border-border pt-1">
          {PRESETS.map(({ id, label: name, reading }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === view.preset}
              disabled={id === 'neighbourhood' && !entitySelected && view.preset !== id}
              className={MENU_ROW}
              onClick={() => {
                onAct({ kind: 'preset', id });
              }}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-data text-foreground">{name}</span>
                <span className="text-caption text-muted-foreground">{reading}</span>
              </span>
              {id === view.preset ? (
                <Check aria-hidden="true" className="size-3.5 shrink-0" />
              ) : null}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Layouts" className="mt-1 border-t border-border pt-1">
          <p className={cn(CAPTION, 'px-2 py-1.5')}>Layout</p>
          {VARIANTS.map(({ id, label: name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === view.variant}
              className={MENU_ROW}
              onClick={() => {
                onAct({ kind: 'variant', id });
              }}
            >
              <span className="flex-1 text-data text-foreground">{name}</span>
              {id === view.variant ? (
                <Check aria-hidden="true" className="size-3.5 shrink-0" />
              ) : null}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
