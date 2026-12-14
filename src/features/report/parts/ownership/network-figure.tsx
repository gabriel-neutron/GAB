import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/utils';
import { useContent } from '../../use-content';
import { ValuesTable } from '../ports-fleet/values-table';
import { ownershipNetworks, type LinkKind, type PartyMark } from './ownership-network';

type Network = (typeof ownershipNetworks)[number];
type Piece = Network['pieces'][number];

// The sizes of the page and of the paper report. The layout is in px of the paper figure: the page
// draws it larger.
const SIZES = {
  page: {
    scale: 1.7,
    title: 'text-report-small',
    text: 'text-report-label',
    gap: 'gap-x-8 gap-y-3',
    panel: 'mt-6',
  },
  paper: {
    scale: 1,
    title: 'text-[8px] leading-[10px]',
    text: 'text-[7.5px] leading-[10px]',
    gap: 'gap-x-4 gap-y-[3px]',
    panel: 'mt-1',
  },
} as const;
type Size = keyof typeof SIZES;

// The line of each kind of link. A link with no ownership is thin and has no arrow.
const LINES: Readonly<Record<LinkKind, string>> = {
  holding: 'stroke-foreground',
  narrower: 'stroke-foreground [stroke-dasharray:2.4_1.6]',
  relation: 'stroke-chart-axis',
};
const THIN = 'fill-none stroke-chart-axis [stroke-width:0.6]';

/** The mark of a party: its shape gives the type, and a full mark has a list entry. */
function Mark({
  mark,
  full,
  x,
  y,
}: {
  readonly mark: PartyMark;
  readonly full: boolean;
  readonly x: number;
  readonly y: number;
}) {
  const paint = cn('stroke-foreground [stroke-width:0.8]', full ? 'fill-foreground' : 'fill-none');
  if (mark === 'person') return <circle cx={x + 3} cy={y} r={2.6} className={paint} />;
  if (mark === 'company')
    return <rect x={x + 0.5} y={y - 2.5} width={5} height={5} className={paint} />;
  const points = {
    structure: [3, -3.2, 6.2, 0, 3, 3.2, -0.2, 0],
    bank: [3, -3, 6.2, 2.6, -0.2, 2.6],
    state: [0.2, -2.8, 5.8, -2.8, 5.8, 0.6, 3, 3.2, 0.2, 0.6],
  }[mark];
  return (
    <polygon
      points={points.map((one, index) => String(one + (index % 2 === 0 ? x : y))).join(' ')}
      className={paint}
    />
  );
}

/** The end of a link at (0, 0): an arrow for a holding, a thin line for a role or a tie. */
function End({ kind, x, y }: { readonly kind: LinkKind; readonly x: number; readonly y: number }) {
  return kind === 'relation' ? (
    <path d={`M${String(x)} ${String(y)}h5`} className={THIN} />
  ) : (
    <path
      d={`M${String(x)} ${String(y - 2.2)}l5 2.2l-5 2.2z`}
      className="fill-foreground stroke-none"
    />
  );
}

/** One group of parties that links join. */
function PieceDrawing({ piece, size }: { readonly piece: Piece; readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.network;
  const { scale } = SIZES[size];
  const names = new Map(piece.nodes.map(({ node }) => [node.id, node.name]));
  return (
    <svg
      width={(piece.width + 2) * scale}
      height={(piece.height + 2) * scale}
      viewBox={`-1 -1 ${String(piece.width + 2)} ${String(piece.height + 2)}`}
      className="shrink-0 font-mono text-[7.5px]"
      aria-hidden="true"
    >
      {piece.stems.map((stem) => (
        <path
          key={`${String(stem.x1)} ${String(stem.y)}`}
          d={`M${String(stem.x1)} ${String(stem.y)}H${String(stem.x2)}`}
          className={THIN}
        />
      ))}
      {piece.brackets.map((one) => (
        <path
          key={`${String(one.x)} ${String(one.y1)}`}
          d={`M${String(one.x - 2)} ${String(one.y1)}h2V${String(one.y2)}h-2`}
          className={THIN}
        />
      ))}
      {piece.links.map(({ link, path, end, text }) => (
        <g key={`${link.from} ${link.to}`}>
          <title>
            {`${names.get(link.from) ?? ''} — ${link.label} — ${names.get(link.to) ?? ''}. ${copy.kinds[link.kind]}. ${copy.proof.replace('{row}', String(link.row))}`}
          </title>
          <path
            d={path}
            className={cn(
              'fill-none',
              LINES[link.kind],
              link.kind === 'relation' ? '[stroke-width:0.6]' : '[stroke-width:0.9]',
            )}
          />
          <End kind={link.kind} x={end.x} y={end.y} />
          <text x={text.x} y={text.y + 2.6} className="fill-label">
            {link.label}
          </text>
        </g>
      ))}
      {piece.nodes.map(({ node, box }) => (
        <g key={node.id}>
          <title>
            {[node.name, copy.marks[node.mark], node.entries.join(', ')]
              .filter((one) => one !== '')
              .join('. ')}
          </title>
          <Mark mark={node.mark} full={node.entries.length > 0} x={box.x} y={box.y} />
          <text x={box.x + 9} y={box.y + 2.6} className="fill-foreground">
            {node.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** One sample of the legend, with its words. */
function Sample({ children, words }: { readonly children: ReactNode; readonly words: string }) {
  return (
    <li className="flex items-center gap-1.5">
      {children}
      {words}
    </li>
  );
}

/** The legend: the marks of the parties, then the lines of the links. */
function Legend({ size }: { readonly size: Size }) {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.network;
  const { scale, text } = SIZES[size];
  const box = (width: number, children: ReactNode) => (
    <svg
      width={width * scale}
      height={8 * scale}
      viewBox={`0 -4 ${String(width)} 8`}
      className="shrink-0"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
  return (
    <ul
      aria-label={copy.legend}
      className={cn('flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-muted-foreground', text)}
    >
      {(['person', 'structure', 'company', 'bank', 'state'] as const).map((mark) => (
        <Sample key={mark} words={copy.marks[mark]}>
          {box(7, <Mark mark={mark} full={false} x={0.5} y={0} />)}
        </Sample>
      ))}
      <Sample words={copy.listed}>{box(7, <Mark mark="company" full x={0.5} y={0} />)}</Sample>
      {(['holding', 'narrower', 'relation'] as const).map((kind) => (
        <Sample key={kind} words={copy.kinds[kind]}>
          {box(
            22,
            <>
              <path
                d="M0 0H16"
                className={cn(
                  'fill-none',
                  LINES[kind],
                  kind === 'relation' ? '[stroke-width:0.6]' : '[stroke-width:0.9]',
                )}
              />
              <End kind={kind} x={16} y={0} />
            </>,
          )}
        </Sample>
      ))}
    </ul>
  );
}

/** One network: its title and its groups of parties. */
function Panel({ network, size }: { readonly network: Network; readonly size: Size }) {
  const sizes = SIZES[size];
  return (
    <section className={sizes.panel}>
      {/* A heading, because the older styles of the report give a paragraph a short line. */}
      <h4 className={cn('font-medium', sizes.title)}>{network.title}</h4>
      <div
        className={cn('flex flex-wrap items-start', size === 'page' ? 'mt-2' : 'mt-px', sizes.gap)}
      >
        {network.pieces.map((piece) => (
          <PieceDrawing key={piece.nodes[0]?.node.id} piece={piece} size={size} />
        ))}
      </div>
    </section>
  );
}

/** Figure 13: the named ownership networks, one panel for each network, and the links as a table. */
export function NetworkFigure() {
  const { ownershipUi } = useContent();
  const copy = ownershipUi.network;
  const names = new Map(
    ownershipNetworks.flatMap((network) =>
      network.pieces.flatMap((piece) => piece.nodes.map(({ node }) => [node.id, node.name])),
    ),
  );
  return (
    <div>
      <Legend size="page" />
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={copy.region}>
        {ownershipNetworks.map((network) => (
          <Panel key={network.id} network={network} size="page" />
        ))}
      </div>
      <ValuesTable
        summary={copy.table}
        head={copy.head}
        rows={ownershipNetworks.flatMap((network) =>
          network.links.map((link) => [
            names.get(link.from) ?? '',
            link.label,
            names.get(link.to) ?? '',
            copy.kinds[link.kind],
            network.title,
            String(link.row),
          ]),
        )}
      />
    </div>
  );
}

/** Figure 13 for the paper report: the networks from `first` to `last`, with the legend above the
 * first network. The two exports draw the same panels: they are one job. */
export function NetworkPrintFigure({
  first,
  last,
}: {
  readonly first: number;
  readonly last: number;
}) {
  return (
    <div data-print-figure className="w-[640px]">
      {first === 0 ? <Legend size="paper" /> : null}
      {ownershipNetworks.slice(first, last + 1).map((network) => (
        <Panel key={network.id} network={network} size="paper" />
      ))}
    </div>
  );
}
