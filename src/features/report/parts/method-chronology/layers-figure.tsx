import { Fragment, useId, useState } from 'react';
import { ArrowDownRight } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { reportGraph, type GraphNode } from '../../report-graph';
import { useContent, type ReportContent } from '../../use-content';
import { useReport } from '../../use-report';

// The layer of the report graph for each layer of the figure, in the same order in all locales.
const LAYER_KEYS = ['Pay', 'Finance', 'Fight'] as const;

// The cell of each layer in the triangle.
const CELLS: Readonly<Record<string, string>> = {
  Pay: 'lg:col-start-2 lg:row-start-1',
  Finance: 'lg:col-start-3 lg:row-start-2',
  Fight: 'lg:col-start-1 lg:row-start-2',
};

// The arrows show the argument of the report; no edge of the data backs them. Each arrow takes the
// free cell between its two layers, and turns to point from one to the other. A turned arrow is
// taller than its box, so it takes a margin.
const LINKS: Readonly<Record<string, { readonly cell: string; readonly turn: string }>> = {
  'Pay>Finance': {
    cell: 'lg:col-start-3 lg:row-start-1 lg:items-start lg:justify-end',
    turn: 'lg:my-3 lg:rotate-45',
  },
  'Pay>Fight': {
    cell: 'lg:col-start-1 lg:row-start-1 lg:items-end lg:justify-end lg:text-right',
    turn: 'lg:my-3 lg:rotate-135',
  },
  'Finance>Fight': {
    cell: 'lg:col-start-2 lg:row-start-2 lg:items-center lg:justify-center lg:text-center',
    turn: 'lg:rotate-180',
  },
};

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Figure 2: the three layers as a triangle, the three links between them, and the three conditions of an entity under watch as a list with hanging letters. The
 * figure gives no count: the squares of the page data were not the counts of the release. */
export function LayersFigure() {
  const { figureTexts, methodUi } = useContent();
  const { layers, arrows, conditions } = figureTexts.fig1;
  return (
    <div className="bg-[linear-gradient(var(--color-chart-grid)_1px,transparent_1px),linear-gradient(90deg,var(--color-chart-grid)_1px,transparent_1px)] bg-size-[2rem_2rem] py-6">
      <p className="bg-background font-mono text-report-label/4 text-label">
        {methodUi.layers.schematic}
      </p>
      {/* A column on a phone; from 1024px a triangle as in the PDF: Pay on top, Fight and
          Finance under it, and each layer linked to the two others. */}
      <ol
        aria-label={methodUi.layers.label}
        className="mx-auto mt-4 grid max-w-4xl lg:grid-cols-3 lg:grid-rows-[auto_auto] lg:gap-x-4 lg:gap-y-6"
      >
        {layers.map((layer, index) => (
          <Fragment key={layer.k}>
            {arrows
              .filter((arrow) => arrow.to === layer.k)
              .map((arrow) => {
                const link = LINKS[`${arrow.from}>${arrow.to}`];
                return (
                  <li
                    key={arrow.from}
                    className={cn(
                      'flex items-center gap-3 py-3 pl-6 lg:flex-col lg:gap-2 lg:p-2',
                      link?.cell,
                    )}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 48 12"
                      className={cn(
                        'h-3 w-16 shrink-0 rotate-90 overflow-visible stroke-foreground',
                        link?.turn,
                      )}
                    >
                      <path d="M0 6 H46 M40 1 L46 6 L40 11" fill="none" strokeWidth="1.25" />
                    </svg>
                    <span className="max-w-[18ch] font-mono text-report-label/4 text-foreground uppercase">
                      <span className="lg:sr-only">
                        {arrow.from} → {arrow.to}:{' '}
                      </span>
                      {arrow.lines.join(' ')}
                    </span>
                  </li>
                );
              })}
            <li
              className={cn(
                'min-w-0 border border-border bg-background p-4',
                CELLS[LAYER_KEYS[index] ?? layer.k],
              )}
            >
              <LayerColumn index={index} layer={layer} />
            </li>
          </Fragment>
        ))}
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
