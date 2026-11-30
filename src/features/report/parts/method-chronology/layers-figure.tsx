import { Fragment, useId, useState, type CSSProperties } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { reportGraph, type GraphNode } from '../../report-graph';
import { useContent, type ReportContent } from '../../use-content';
import { useReport } from '../../use-report';

// The layer of the report graph for each layer of the figure, in the same order in all locales.
const LAYER_KEYS = ['Pay', 'Finance', 'Fight'] as const;

// The width of the arrow columns between the cards in the row.
const GAP = '7rem';

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Figure 2: the three layers in one row in the order of the money, the three links between them,
 * and the three conditions of an entity under watch as a list with hanging letters. The figure
 * gives no count: the squares of the page data were not the counts of the release. */
export function LayersFigure() {
  const { figureTexts, methodUi } = useContent();
  const { layers, arrows, conditions } = figureTexts.fig1;
  // A link between two neighbours goes between their cards; the other link goes under the row.
  const next = (index: number) =>
    arrows.find((arrow) => arrow.from === layers[index]?.k && arrow.to === layers[index + 1]?.k);
  const long = arrows.find((arrow) => !layers.some((_, index) => next(index) === arrow));
  return (
    <div className="bg-[linear-gradient(var(--color-chart-grid)_1px,transparent_1px),linear-gradient(90deg,var(--color-chart-grid)_1px,transparent_1px)] bg-size-[2rem_2rem] py-6">
      <p className="bg-background font-mono text-report-label/4 text-label">
        {methodUi.layers.schematic}
      </p>
      {/* A column on a phone; from 1024px one row: Pay, Finance, Fight, with the link from Pay to
          Fight as a bracket under the row. */}
      <ol
        aria-label={methodUi.layers.label}
        style={{ '--gap': GAP } as CSSProperties}
        className="mt-4 grid lg:grid-cols-[minmax(0,1fr)_var(--gap)_minmax(0,1fr)_var(--gap)_minmax(0,1fr)]"
      >
        {layers.map((layer, index) => {
          const arrow = next(index);
          return (
            <Fragment key={layer.k}>
              <li className="min-w-0 border border-border bg-background p-4">
                <LayerColumn index={index} layer={layer} />
              </li>
              {arrow === undefined ? null : (
                <li className="flex items-center gap-3 py-3 pl-6 lg:flex-col lg:justify-center lg:gap-2 lg:p-2 lg:text-center">
                  <Arrow className="rotate-90 lg:rotate-0" />
                  <ArrowLabel arrow={arrow} />
                </li>
              )}
            </Fragment>
          );
        })}
        {long === undefined ? null : (
          <li className="flex items-center gap-3 py-3 pl-6 lg:col-span-full lg:block lg:p-0">
            <Arrow className="rotate-90 lg:hidden" />
            {/* The bracket runs from the middle of the first card to the middle of the last. */}
            <div className="contents lg:relative lg:mx-[calc((100%-2*var(--gap))/6)] lg:block lg:h-8 lg:border-x lg:border-b lg:border-foreground">
              <svg
                aria-hidden="true"
                viewBox="0 0 12 8"
                className="absolute -top-px -right-[6.5px] hidden h-2 w-3 overflow-visible stroke-foreground lg:block"
              >
                <path d="M1 7 L6 1 L11 7" fill="none" strokeWidth="1.25" />
              </svg>
              <span className="lg:absolute lg:-bottom-2 lg:left-1/2 lg:-translate-x-1/2 lg:bg-background lg:px-2 lg:whitespace-nowrap">
                <ArrowLabel arrow={long} />
              </span>
            </div>
          </li>
        )}
      </ol>
      <section
        aria-label={methodUi.layers.conditions}
        className="mt-12 border-t border-foreground bg-background pt-3"
      >
        <h4 className="font-mono text-report-label uppercase text-label">
          {methodUi.layers.conditions}
        </h4>
        <ol className="mt-6 grid gap-8 lg:grid-cols-3">
          {conditions.map((one) => (
            <li
              key={one.letter}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)] md:grid-cols-[6rem_minmax(0,1fr)]"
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
