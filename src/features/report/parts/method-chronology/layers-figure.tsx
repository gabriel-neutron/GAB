import { Fragment, useId, useState } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { reportGraph, type GraphNode } from '../../report-graph';
import { useContent, type ReportContent } from '../../use-content';
import { useReport } from '../../use-report';

// The layer of the report graph for each layer of the figure, in the same order in all locales.
const LAYER_KEYS = ['Pay', 'Finance', 'Fight'] as const;

// From 1024px, the place of each layer and link in the triangle: Pay on top, Fight and Finance
// under it. The grid has two equal columns, a 6rem column for the Finance-to-Fight arrow, and two
// equal columns.
const PLACES: Readonly<Record<string, string>> = {
  Pay: 'lg:col-start-2 lg:col-span-3 lg:row-start-1',
  Fight: 'lg:col-start-1 lg:col-span-2 lg:row-start-2',
  Finance: 'lg:col-start-4 lg:col-span-2 lg:row-start-2',
  'Pay>Fight': 'lg:col-start-1 lg:row-start-1 lg:items-end lg:justify-end lg:text-right',
  'Pay>Finance': 'lg:col-start-5 lg:row-start-1 lg:items-start lg:justify-end lg:text-left',
  'Finance>Fight': 'lg:col-start-3 lg:row-start-2 lg:items-center lg:justify-center lg:text-center',
};

// Each arrow turns to point from one layer to the other.
const TURNS: Readonly<Record<string, string>> = {
  'Pay>Fight': 'lg:rotate-135',
  'Pay>Finance': 'lg:rotate-45',
  'Finance>Fight': 'lg:rotate-180',
};

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Figure 2: the three layers as a triangle with the three links between them, and beside it the
 * three conditions of an entity under watch as a list with hanging letters. The figure gives no
 * count: the squares of the page data were not the counts of the release. */
export function LayersFigure() {
  const { figureTexts, methodUi } = useContent();
  const { layers, arrows, conditions } = figureTexts.fig1;
  const order = (key: string) => layers.findIndex((layer) => layer.k === key);
  return (
    <div className="grid gap-12 py-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-center">
      <ol
        aria-label={methodUi.layers.label}
        className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_minmax(0,1fr)_minmax(0,1fr)] lg:gap-y-10"
      >
        {layers.map((layer, index) => (
          <Fragment key={layer.k}>
            {/* Each link comes just before the layer it points to, so a reader meets the source
                of a link before the link. */}
            {arrows
              .filter((arrow) => arrow.to === layer.k)
              .toSorted((a, b) => order(b.from) - order(a.from))
              .map((arrow) => {
                const key = `${arrow.from}>${arrow.to}`;
                return (
                  <li
                    key={key}
                    className={cn(
                      'flex items-center gap-3 py-3 pr-6 pl-6 lg:flex-col lg:gap-3 lg:p-2',
                      PLACES[key],
                    )}
                  >
                    <Arrow className={cn('rotate-90', TURNS[key])} />
                    <ArrowLabel arrow={arrow} />
                  </li>
                );
              })}
            <li
              className={cn(
                'min-w-0 border border-border bg-background p-4',
                PLACES[LAYER_KEYS[index] ?? layer.k],
              )}
            >
              <LayerColumn index={index} layer={layer} />
            </li>
          </Fragment>
        ))}
      </ol>
      <section
        aria-label={methodUi.layers.conditions}
        className="border-t border-foreground pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
      >
        <ol className="grid gap-8">
          {conditions.map((one) => (
            <li
              key={one.letter}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)] md:grid-cols-[6rem_minmax(0,1fr)] lg:grid-cols-[4rem_minmax(0,1fr)]"
            >
              <span
                aria-hidden="true"
                className="font-mono text-report-number leading-[0.8] tracking-[-0.06em] text-foreground"
              >
                {one.letter}
              </span>
              <span className="border-t border-divider pt-2">
                <span className="block text-report-lead text-balance">{one.title}</span>
                <span className="mt-2 block max-w-[52ch] text-report-small text-muted-foreground">
                  {one.text}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

type Link = ReportContent['figureTexts']['fig1']['arrows'][number];

function Arrow({ className }: { readonly className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 12"
      className={cn('h-3 w-12 shrink-0 overflow-visible stroke-foreground', className)}
    >
      <path d="M0 6 H46 M40 1 L46 6 L40 11" fill="none" strokeWidth="1.25" />
    </svg>
  );
}

function ArrowLabel({ arrow }: { readonly arrow: Link }) {
  return (
    <span className="font-mono text-report-label/4 text-foreground uppercase">
      <span className="lg:sr-only">
        {arrow.from} → {arrow.to}:{' '}
      </span>
      {arrow.lines.join(' ')}
    </span>
  );
}

interface LayerColumnProps {
  readonly index: number;
  readonly layer: ReportContent['figureTexts']['fig1']['layers'][number];
}

function LayerColumn({ index, layer }: LayerColumnProps) {
  const { openNode } = useReport();
  const { methodUi } = useContent();
  const [open, setOpen] = useState(false);
  const key = LAYER_KEYS[index] ?? layer.k;
  const nodes = reportGraph.layer(key);
  const list = useId();
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <p className="font-mono text-report-label text-label tabular-nums">
          {String(index + 1).padStart(2, '0')}
        </p>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={list}
          aria-label={methodUi.layers.open}
          title={methodUi.layers.open}
          onClick={() => {
            setOpen(!open);
          }}
          className={cn(
            '-mt-3 -mr-3 flex size-11 items-center justify-center text-label hover:text-foreground',
            FOCUS,
          )}
        >
          <ArrowDownRight
            aria-hidden="true"
            className={cn('size-3.5 transition-transform', open && 'rotate-180')}
          />
        </button>
      </div>
      <h4 className="mt-1 text-report-lead font-medium tracking-[-0.02em]">{layer.k}</h4>
      <p className="mt-1 text-report-small text-balance text-muted-foreground">{layer.d}</p>
      <ul className="mt-3 border-t border-divider">
        {layer.items.map((item) => (
          <li key={item} className="border-b border-divider py-1.5 text-report-small">
            {item}
          </li>
        ))}
      </ul>
      <ul id={list} hidden={!open} className="mt-3 flex flex-wrap gap-1">
        {nodes.map((node: GraphNode) => (
          <li key={node.node_id}>
            <button
              type="button"
              onClick={(event) => {
                openNode(node.node_id, event.currentTarget);
              }}
              className={cn(
                'flex min-h-11 items-center border border-border px-2 text-report-small hover:border-foreground',
                FOCUS,
              )}
            >
              {node.short_label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
