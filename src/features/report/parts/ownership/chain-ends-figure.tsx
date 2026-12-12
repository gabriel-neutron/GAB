import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { useContent } from '../../use-content';
import { ValuesTable } from '../ports-fleet/values-table';
import { chainEnds, type Group, type LayerName } from './chain-ends';

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

// Four marks, each with its own shape, so the figure reads with no colour: a full square (an owner
// is documented), a half square (a register was searched, and it gives no owner), a square with a
// dot (a register was searched, and the chain stays open) and an empty square (no search).
const MARKS = {
  documented: 'bg-foreground',
  register: 'border border-signal bg-[linear-gradient(135deg,var(--signal)_50%,transparent_50%)]',
  open: 'border border-signal bg-[radial-gradient(circle,var(--signal)_30%,transparent_36%)]',
  none: 'border border-chart-axis',
} as const;
type Mark = keyof typeof MARKS;
const MARK_OF_STOP: readonly Mark[] = [
  'documented',
  'documented',
  'documented',
  'register',
  'register',
];
const MARK_OF_GROUP: Readonly<Record<Group, Mark>> = { searched: 'open', notSearched: 'none' };

// The sizes of the page and of the paper report. The paper figure is 640px wide.
const SIZES = {
  page: {
    square: 'size-2.5',
    gap: 'gap-[3px] pt-1.5',
    text: 'text-report-small',
    label: 'text-report-label',
    row: 'gap-x-6 gap-y-1.5 py-2 md:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]',
    indent: 'md:pl-6',
  },
  paper: {
    square: 'size-[5px]',
    gap: 'gap-[1.5px]',
    text: 'text-[8.5px] leading-[10px]',
    label: 'text-[7.5px] leading-[10px]',
    row: 'grid-cols-[290px_minmax(0,1fr)] gap-x-3 py-[2.5px]',
    indent: 'pl-3',
  },
} as const;
type Size = keyof typeof SIZES;

/** One square for each entity. The row gives the count in words, so the squares are decoration. */
function Squares({
  count,
  mark,
  size,
}: {
  readonly count: number;
  readonly mark: Mark;
  readonly size: Size;
}) {
  return (
    <span aria-hidden="true" className={cn('flex flex-wrap content-start', SIZES[size].gap)}>
      {Array.from({ length: count }, (_, index) => (
        // The squares never move, so their place is their identity.
        <span key={index} className={cn('shrink-0', SIZES[size].square, MARKS[mark])} />
      ))}
    </span>
  );
}

/** A count with its denominator. The count is in the text colour, and the rest is a label. */
function Count({
  count,
  total,
  size,
}: {
  readonly count: number;
  readonly total: number;
  readonly size: Size;
}) {
  const { ownershipUi } = useContent();
  const [before = '', after = ''] = ownershipUi.figure.of
    .replace('{total}', String(total))
    .split('{n}');
  return (
    <span className={cn('shrink-0 font-mono tabular-nums text-label', SIZES[size].label)}>
      {before}
      <span className="text-foreground">{count}</span>
      {after}
    </span>
  );
}

/** One row: the name of a stop or of a class, its count with its denominator, and its squares. */
function Row({
  name,
  count,
  total,
  mark,
  size,
}: {
  readonly name: string;
  readonly count: number;
  readonly total: number;
  readonly mark: Mark;
  readonly size: Size;
}) {
  const sizes = SIZES[size];
  return (
    <li className={cn('grid border-t border-divider', sizes.row)}>
      <span className={cn('flex items-baseline justify-between gap-3', sizes.text)}>
        <span className="min-w-0 break-words">{name}</span>
        <Count count={count} total={total} size={size} />
      </span>
      <Squares count={count} mark={mark} size={size} />
    </li>
  );
}

/** The chart of one layer: stops 1 to 5, then stop 6 in its two groups and by class of reason.
 * Each entity is one square, in one row only. */
function Chart({ layer, size }: { readonly layer: LayerName; readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.figure;
  const sizes = SIZES[size];
  const ends = chainEnds.of(layer);
  const stop6 = ends.stops[5] ?? 0;
  // The classes in the order of their counts in the whole set, so the rows keep their place in
  // each layer. A class with no entity in the whole set has no row.
  const order = chainEnds
    .of('All')
    .classes.filter((one) => one.entities > 0)
    .sort((a, b) => b.entities - a.entities)
    .map((one) => one.name);
  const classNames: Readonly<Partial<Record<string, string>>> = copy.classes;
  return (
    <div>
      <ul
        aria-label={copy.legend}
        className={cn('flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground', sizes.label)}
      >
        {(Object.keys(MARKS) as Mark[]).map((mark) => (
          <li key={mark} className="flex items-center gap-2 font-mono">
            <span aria-hidden="true" className={cn('shrink-0', sizes.square, MARKS[mark])} />
            {copy.marks[mark]}
          </li>
        ))}
      </ul>
      <ol className={cn('border-b border-divider', size === 'page' ? 'mt-4' : 'mt-1.5')}>
        {MARK_OF_STOP.map((mark, index) => (
          <Row
            key={copy.stops[index]}
            name={copy.stops[index] ?? ''}
            count={ends.stops[index] ?? 0}
            total={ends.entities}
            mark={mark}
            size={size}
          />
        ))}
      </ol>
      <p
        className={cn(
          'flex items-baseline justify-between gap-3 border-t border-foreground',
          sizes.text,
          size === 'page' ? 'mt-6 py-2 md:max-w-[26rem]' : 'mt-1.5 w-[290px] py-[2.5px]',
        )}
      >
        <span>{copy.stops[5]}</span>
        <Count count={stop6} total={ends.entities} size={size} />
      </p>
      {(['searched', 'notSearched'] as const).map((group) => (
        <div key={group} className={sizes.indent}>
          <p
            className={cn(
              'flex items-baseline gap-3 font-mono text-label',
              sizes.label,
              size === 'page' ? 'pt-3 pb-1.5' : 'pt-1 pb-0.5',
            )}
          >
            <span>{copy.groups[group]}</span>
            <Count count={ends.groups[group]} total={stop6} size={size} />
          </p>
          <ul>
            {order
              .flatMap((name) => ends.classes.filter((one) => one.name === name))
              .filter((one) => one.group === group)
              .map((one) => (
                <Row
                  key={one.name}
                  name={classNames[one.name] ?? one.name}
                  count={one.entities}
                  total={stop6}
                  mark={MARK_OF_GROUP[group]}
                  size={size}
                />
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The table of where the chains end: one row for each stop and one column for each layer. The
 * first row gives the denominator of each column. */
function StopsTable({ size }: { readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.figure;
  const columns = chainEnds.layers.map((layer) => chainEnds.of(layer));
  const rows: readonly (readonly [string, readonly number[]])[] = [
    [copy.total, columns.map((one) => one.entities)],
    ...copy.stops.map(
      (stop, index) => [stop, columns.map((one) => one.stops[index] ?? 0)] as const,
    ),
    [`${copy.part}: ${copy.groups.searched}`, columns.map((one) => one.groups.searched)],
    [`${copy.part}: ${copy.groups.notSearched}`, columns.map((one) => one.groups.notSearched)],
  ];
  // The older styles of the paper route set the type and the pads of a table: the paper sizes
  // must win over them.
  const cell = size === 'page' ? 'py-1.5 pl-2 md:pl-4' : 'py-[1.5px]! pr-0! pl-4!';
  return (
    <table
      className={cn(
        'w-full border-collapse text-left font-mono tabular-nums',
        SIZES[size].label,
        size === 'paper' && 'mt-0! text-[7.5px]!',
      )}
    >
      <caption className={cn('text-left text-label', size === 'page' ? 'pb-2' : 'mb-0.5!')}>
        {copy.table}
      </caption>
      <thead className="text-label">
        <tr className="border-b border-foreground">
          <th
            scope="col"
            className={cn('font-normal', size === 'page' ? 'py-1' : 'p-0! py-[1.5px]!')}
          >
            {copy.stop}
          </th>
          {chainEnds.layers.map((layer) => (
            <th key={layer} scope="col" className={cn('text-right font-normal', cell)}>
              {copy.tableLayers[layer]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, values], at) => (
          <tr key={name} className={cn('border-b border-divider', at === 0 && 'text-label')}>
            <th
              scope="row"
              className={cn('font-normal', size === 'page' ? 'py-1.5' : 'p-0! py-[1.5px]!')}
            >
              {name}
            </th>
            {values.map((value, index) => (
              <td key={chainEnds.layers[index]} className={cn('text-right', cell)}>
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Figure 12: where the ownership chains of the entities under watch end. A button for each layer
 * chooses the chart. The table of the stops stays open under it, and a second table gives the
 * reasons of stop 6 for each layer. */
export function ChainEndsFigure() {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.figure;
  const [layer, setLayer] = useState<LayerName>('All');
  const chart = useId();
  const classNames: Readonly<Partial<Record<string, string>>> = copy.classes;
  const all = chainEnds.of('All');
  const classRow = (name: string): string[] =>
    chainEnds.layers.map((one) =>
      String(chainEnds.of(one).classes.find((row) => row.name === name)?.entities ?? 0),
    );
  const table: ReactNode = (
    <ValuesTable
      summary={copy.classTable}
      head={[copy.reason, ...chainEnds.layers.map((one) => copy.layerNames[one])]}
      rows={[
        [copy.atStop6, ...chainEnds.layers.map((one) => String(chainEnds.of(one).stops[5] ?? 0))],
        ...all.classes
          .filter((one) => one.entities > 0)
          .map((one) => [
            `${copy.groups[one.group]}: ${classNames[one.name] ?? one.name}`,
            ...classRow(one.name),
          ]),
      ]}
    />
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label={copy.layers} className="flex flex-wrap gap-2">
          {chainEnds.layers.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={one === layer}
              aria-controls={chart}
              onClick={() => {
                setLayer(one);
              }}
              className={cn(
                'flex min-h-11 items-baseline gap-2 border px-3 py-2 text-report-small',
                FOCUS,
                one === layer
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-input hover:bg-surface-secondary',
              )}
            >
              {copy.layerNames[one]}
              <span className="font-mono text-report-label tabular-nums">
                {chainEnds.of(one).entities}
              </span>
            </button>
          ))}
        </div>
        <p className="font-mono text-report-label text-label">{copy.unit}</p>
      </div>
      {/* A screen reader hears the layer that the chart now shows. */}
      <p role="status" className="sr-only">
        {copy.layerNames[layer]} {chainEnds.of(layer).entities}
      </p>
      <div id={chart} className="mt-6">
        <Chart layer={layer} size="page" />
      </div>
      <div
        className="mt-10 overflow-x-auto px-1"
        tabIndex={0}
        role="region"
        aria-label={copy.table}
      >
        <StopsTable size="page" />
      </div>
      {table}
    </div>
  );
}

/** Figure 12 for the paper report: the chart of all the layers and the table of the stops. */
export function ChainEndsPrintFigure() {
  const { ownershipUi } = useContent();
  return (
    <div data-print-figure className="w-[640px]">
      <p className="mb-1 font-mono text-[7.5px] leading-[10px] text-label">
        {ownershipUi.figure.unit}
      </p>
      <Chart layer="All" size="paper" />
      <div className="mt-2 border-t border-foreground pt-1">
        <StopsTable size="paper" />
      </div>
    </div>
  );
}
