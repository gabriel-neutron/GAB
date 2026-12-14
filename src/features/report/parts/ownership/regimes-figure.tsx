import { cn } from '@/shared/lib/utils';
import { useContent } from '../../use-content';
import { CLASSES, measuresOf, pairsOf, REGIMES, type Measure, type PairClass } from './regimes';

// The mark of each measure. Each one has its own shape, so the matrix reads with no colour: a full
// cell (asset freeze), a half cell (sector measure only) and an empty cell (no measure).
const MEASURE_MARKS: Readonly<Record<Measure, string>> = {
  'asset freeze': 'bg-foreground',
  'sector measure only':
    'border border-signal bg-[linear-gradient(135deg,var(--signal)_50%,transparent_50%)]',
  none: 'border border-chart-axis',
};
// The fill of each class of the bar. An empty segment has no documented share: the count is
// in it in words.
const CLASS_MARKS: Readonly<Record<PairClass, string>> = {
  listed: 'bg-foreground text-background',
  meets: 'bg-signal text-background',
  other: 'bg-chart-axis',
  none: 'border border-chart-axis text-foreground',
};

// The sizes of the page and of the paper report. The paper figure is 640px wide.
const SIZES = {
  page: {
    grid: 'gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]',
    text: 'text-report-small',
    label: 'text-report-label',
    cell: 'h-3.5',
    cellPad: 'px-1 py-1',
    swatch: 'h-3 w-5',
    bar: 'h-8',
    gap: 'mt-5',
    legend: 'gap-x-5 gap-y-1.5',
  },
  paper: {
    grid: 'grid-cols-[262px_minmax(0,1fr)] gap-x-7',
    text: 'text-[10.5px] leading-[14px]',
    label: 'text-[9.5px] leading-[13px]',
    cell: 'h-[9px]',
    cellPad: 'px-[3px] py-px',
    swatch: 'h-[8px] w-[14px]',
    bar: 'h-[24px]',
    gap: 'mt-[13px]',
    legend: 'gap-x-3 gap-y-[3px]',
  },
} as const;
type Size = keyof typeof SIZES;

/** The matrix: one row for each owner, one column for each regime, and the measure in each cell. */
function Matrix({ size }: { readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.regimes;
  const sizes = SIZES[size];
  // The older styles of the paper route set the type and the pads of a table: these must win.
  const pad = size === 'page' ? sizes.cellPad : 'px-[3px]! py-px!';
  return (
    <div>
      <p className={cn('font-medium', sizes.text)}>{copy.matrix}</p>
      <ul
        aria-hidden="true"
        className={cn(
          'mt-1.5 flex flex-wrap font-mono text-muted-foreground',
          sizes.label,
          sizes.legend,
        )}
      >
        {(Object.keys(MEASURE_MARKS) as Measure[]).map((measure) => (
          <li key={measure} className="flex items-center gap-1.5">
            <span className={cn('shrink-0', sizes.swatch, MEASURE_MARKS[measure])} />
            {copy.measures[measure]}
          </li>
        ))}
      </ul>
      <table
        className={cn(
          'w-full table-fixed border-collapse text-left',
          sizes.text,
          size === 'page' ? 'mt-3' : 'mt-[6px]! text-[10.5px]!',
        )}
      >
        <thead className={cn('font-mono text-label', sizes.label)}>
          <tr className="border-b border-foreground">
            <th scope="col" className={cn('w-[34%] pl-0! text-left! font-normal', pad)}>
              {copy.owner}
            </th>
            {REGIMES.map((regime) => (
              <th key={regime} scope="col" className={cn('text-left! font-normal', pad)}>
                {copy.short[regime]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(copy.owners).map(([owner, name]) => {
            const measures = measuresOf(owner);
            return (
              <tr key={owner} className="border-b border-divider">
                <th scope="row" className={cn('pl-0! font-normal whitespace-nowrap', pad)}>
                  {name}
                </th>
                {REGIMES.map((regime) => (
                  <td key={regime} className={pad}>
                    <span
                      aria-hidden="true"
                      className={cn('block', sizes.cell, MEASURE_MARKS[measures[regime]])}
                    />
                    <span className="sr-only">{copy.measures[measures[regime]]}</span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The bars: one for each regime, cut in the classes of the pairs whose owner the regime freezes.
 * All the bars have one scale. A count is in its segment when the segment has room for it. */
function Bars({ size }: { readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.regimes;
  const sizes = SIZES[size];
  const most = Math.max(...pairsOf.map((one) => one.frozen));
  return (
    <div>
      <p className={cn('font-medium', sizes.text)}>{copy.bars}</p>
      <ul
        aria-hidden="true"
        className={cn(
          'mt-1.5 flex flex-wrap font-mono text-muted-foreground',
          sizes.label,
          sizes.legend,
        )}
      >
        {CLASSES.map((one) => (
          <li key={one} className="flex items-center gap-1.5">
            <span className={cn('shrink-0', sizes.swatch, CLASS_MARKS[one])} />
            {copy.classes[one]}
          </li>
        ))}
      </ul>
      <ul>
        {pairsOf.map(({ regime, frozen, classes }) => (
          <li key={regime} className={sizes.gap}>
            <p className={sizes.text}>
              {copy.names[regime]}
              {': '}
              <span className="font-medium">
                {copy.listed
                  .replace('{n}', String(classes.listed))
                  .replace('{total}', String(frozen))}
              </span>
            </p>
            <div
              aria-hidden="true"
              className={cn('mt-1 flex gap-[2px]', sizes.bar)}
              style={{ width: `${String((100 * frozen) / most)}%` }}
            >
              {CLASSES.map((one) => (
                <span
                  key={one}
                  className={cn(
                    'flex min-w-0 items-center justify-center overflow-hidden font-mono tabular-nums',
                    sizes.label,
                    CLASS_MARKS[one],
                  )}
                  style={{ flexGrow: classes[one], flexBasis: 0 }}
                >
                  {/* A thin segment has no room for its count: the list below gives it. */}
                  {classes[one] / most > 0.05 ? classes[one] : null}
                </span>
              ))}
            </div>
            <p className="sr-only">
              {CLASSES.map((one) => `${copy.classes[one]}: ${String(classes[one])}`).join('. ')}
            </p>
          </li>
        ))}
      </ul>
      {/* A block, because the older styles of the paper route take the margin of a paragraph. */}
      <div className={sizes.gap}>
        <p className={cn('font-mono text-label', sizes.label)}>
          {copy.other.replace(
            '{counts}',
            pairsOf
              .map((one) => `${copy.short[one.regime]} ${String(one.classes.other)}`)
              .join(', '),
          )}
        </p>
      </div>
    </div>
  );
}

function Panels({ size }: { readonly size: Size }) {
  return (
    <div className={cn('grid', SIZES[size].grid)}>
      <Matrix size={size} />
      <Bars size={size} />
    </div>
  );
}

/** Figure 12: the measure of each regime on the owners, and the companies of the frozen owners
 * that each regime lists by name. */
export function RegimesFigure() {
  return <Panels size="page" />;
}

/** Figure 12 for the paper report. The two exports draw the same panels: they are one job. */
export function RegimesPrintFigure() {
  return (
    <div data-print-figure className="w-[640px]">
      <Panels size="paper" />
    </div>
  );
}
