import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useInView } from 'motion/react';
import { ChevronDown, Maximize2, Minimize2 } from 'lucide-react';
import { EntityGlyph } from '@/shared/entity-glyph';
import { cn } from '@/shared/lib/utils';
import figures from '../../data/publication-figures.json';
import { accent } from '../../primitives/accent';
import { reportGraph } from '../../report-graph';
import { useContent } from '../../use-content';
import { useReport } from '../../use-report';
import { BANDS, ownershipGraph, type Entity, type Link } from './ownership-graph';

const keyOf = (link: Link): string => `${link.from}>${link.to}`;
// The chain that the figure shows at rest: from the State, through Transneft, to Novoport Holding
// (the holding of the port of Novorossiysk), and from
// Nord Axis to Vostok Oil and the 2Rivers network. The text names each of these links.
const CHAIN = new Set(['N-O001>N-P034', 'N-P034>N-O020', 'N-O049>N-O050', 'N-O049>N-O046']);
const chainNodes = new Set([...CHAIN].flatMap((key) => key.split('>')));
// On a phone, a band shows its first entities and a button opens the rest.
const PHONE_FIRST = 3;

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const LEGEND = [
  { key: 'possède, contrôle ou gère', dash: undefined, proposed: false, width: 1.5 },
  { key: 'lien personnel ou de direction', dash: '1 3', proposed: false, width: 1 },
  { key: 'fait proposé, en attente de validation', dash: '5 3', proposed: true, width: 1.5 },
] as const;
const typeOf = (id: string): string => reportGraph.glyph(reportGraph.node(id)?.type ?? '');

const dashOf = (link: Link): string | undefined =>
  link.personal ? '1 3' : link.proposed ? '5 3' : undefined;

// The bands group the entities by class, so an owner can sit below what it holds: an arrowhead
// at the end of each ownership line gives its direction, from the owner to what it holds.
const ARROW = { foreground: 'ownership-arrow', signal: 'ownership-arrow-signal' } as const;
const arrowOf = (link: { readonly personal: boolean; readonly proposed: boolean }) =>
  link.personal ? undefined : `url(#${link.proposed ? ARROW.signal : ARROW.foreground})`;

/** The two arrowheads, one per stroke colour. A marker cannot take the colour of its line. */
function Arrows() {
  return (
    <defs>
      {[
        [ARROW.foreground, 'fill-foreground'],
        [ARROW.signal, accent.fill],
      ].map(([id, fill]) => (
        <marker
          key={id}
          id={id}
          viewBox="0 0 6 6"
          refX="6"
          refY="3"
          markerWidth="6"
          markerHeight="6"
          markerUnits="userSpaceOnUse"
          orient="auto"
        >
          <path d="M0,0 L6,3 L0,6 z" className={fill} />
        </marker>
      ))}
    </defs>
  );
}

/** One curve from the owner to what it holds, between the edges of the two boxes. */
function curve(from: Box, to: Box): string {
  const sx = from.x + from.w / 2;
  const tx = to.x + to.w / 2;
  if (Math.abs(from.y - to.y) < 4) {
    const lift = Math.min(40, Math.abs(tx - sx) / 3 + 12);
    return `M${sx},${from.y} C${sx},${from.y - lift} ${tx},${to.y - lift} ${tx},${to.y}`;
  }
  const down = to.y > from.y;
  const sy = down ? from.y + from.h : from.y;
  const ty = down ? to.y : to.y + to.h;
  const mid = (sy + ty) / 2;
  return `M${sx},${sy} C${sx},${mid} ${tx},${mid} ${tx},${ty}`;
}

/** Figure 12: the entities in four bands, from the State at the top to the intermediaries at the
 * bottom, an owner above what it holds, and the links drawn between them. Pointing at an entity
 * shows its links in words; a click opens its panel. */
// External constraint: the browser says through an event when an element enters or leaves the
// full screen. The release render has no full screen.
const onFullScreen = (listener: () => void): (() => void) => {
  document.addEventListener('fullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
  };
};

export function OwnershipFigure() {
  const { openNode } = useReport();
  const { ownershipUi, figureTexts } = useContent();
  const copy = ownershipUi.figure;
  // The words of the page for a French label of the data of the figure.
  const { entities, links, english } = useMemo(() => {
    const data: Readonly<Partial<Record<string, string>>> = figureTexts.dataLabels;
    const figure: Readonly<Partial<Record<string, string>>> = figureTexts.figures['12'].labels;
    const label = (french: string): string => data[french] ?? figure[french] ?? french;
    return { ...ownershipGraph(figures.f12, label), english: label };
  }, [figureTexts]);
  const nameOf = new Map(entities.map((one) => [one.id, one.name]));
  const [active, setActive] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<ReadonlyMap<string, Box>>(new Map());
  const [openBands, setOpenBands] = useState<ReadonlySet<number>>(new Set());
  const frame = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  // The bands wrap to the width, so the full screen gives a wider and shorter graph.
  const full = useSyncExternalStore(
    onFullScreen,
    () => document.fullscreenElement !== null && document.fullscreenElement === shell.current,
    () => false,
  );
  const toggleFull = () => {
    if (full) void document.exitFullscreen();
    else void shell.current?.requestFullscreen();
  };
  const chips = useRef(new Map<string, HTMLButtonElement>());
  const near = useInView(frame, { once: true, margin: '400px 0px' });

  // An adapter: the browser lays out the boxes, and the curves follow them on each resize.
  useEffect(() => {
    const node = frame.current;
    if (!near || node === null) return undefined;
    const measure = () => {
      const origin = node.getBoundingClientRect();
      const next = new Map<string, Box>();
      chips.current.forEach((chip, id) => {
        const rect = chip.getBoundingClientRect();
        // A chip that a phone hides has no box, and draws no curve.
        if (rect.width === 0) return;
        next.set(id, {
          x: rect.left - origin.left,
          y: rect.top - origin.top,
          w: rect.width,
          h: rect.height,
        });
      });
      setBoxes(next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [near]);

  const own = active === null ? [] : links.filter((l) => l.from === active || l.to === active);
  const lit = active === null ? chainNodes : new Set(own.flatMap((l) => [l.from, l.to]));

  const chip = (one: Entity, hideOnPhone = false) => (
    <button
      key={one.id}
      ref={(element) => {
        if (element === null) chips.current.delete(one.id);
        else chips.current.set(one.id, element);
      }}
      type="button"
      onPointerEnter={() => {
        setActive(one.id);
      }}
      onFocus={() => {
        setActive(one.id);
      }}
      onClick={(event) => {
        // The panel opens outside the graph, so it needs the page: the full screen closes.
        if (full) void document.exitFullscreen();
        openNode(one.id, event.currentTarget);
      }}
      className={cn(
        'relative flex min-h-11 max-w-[18rem] min-w-0 flex-col items-start justify-center border bg-background px-2 py-1.5 text-left transition-opacity duration-100',
        FOCUS,
        hideOnPhone && 'max-md:hidden',
        one.id === active || (active === null && chainNodes.has(one.id))
          ? 'border-foreground'
          : 'border-transparent hover:border-foreground',
        // A chip out of the active set dims to the muted text colour, which keeps 4.5:1.
        active !== null && !lit.has(one.id) && 'text-muted-foreground',
      )}
    >
      <span
        className={cn(
          'flex items-baseline gap-1.5 break-words',
          one.band === 0 ? 'text-report-small ' : 'text-report-small',
        )}
      >
        <EntityGlyph type={typeOf(one.id)} size={one.band === 0 ? 10 : 8} className="shrink-0" />
        <span
          className={cn(
            one.band === 3 &&
              'underline decoration-muted-foreground/60 decoration-dotted decoration-1 underline-offset-4',
          )}
        >
          {one.name}
        </span>
      </span>
      <span className="font-mono text-report-label/4 text-muted-foreground">
        {one.holding ?? one.kind}
      </span>
    </button>
  );

  return (
    <div>
      <div ref={shell} className={cn(full && 'overflow-auto bg-background p-6')}>
        <div className="mb-6 flex items-start gap-6">
          <ul className="flex flex-1 flex-wrap gap-x-6 gap-y-2" aria-label={copy.legend}>
            {LEGEND.filter((item) => !item.proposed || links.some((link) => link.proposed)).map(
              (item) => (
                <li
                  key={item.key}
                  className="flex items-center gap-2 text-report-small text-muted-foreground"
                >
                  {/* The arrowheads are defined once, in the svg of the figure below. */}
                  <svg aria-hidden="true" width="32" height="8" className="shrink-0">
                    <line
                      x1="0"
                      y1="4"
                      x2="32"
                      y2="4"
                      strokeWidth={item.width}
                      strokeDasharray={item.dash}
                      markerEnd={arrowOf({
                        personal: item.dash === '1 3',
                        proposed: item.proposed,
                      })}
                      className={item.proposed ? accent.stroke : 'stroke-foreground'}
                    />
                  </svg>
                  {english(item.key)}
                </li>
              ),
            )}
            <li className="flex items-center gap-2 text-report-small text-muted-foreground">
              <span
                aria-hidden="true"
                className="h-3 w-8 shrink-0 border border-dashed border-signal/70"
              />
              {english('propriétaire inconnu')}
            </li>
          </ul>
          <button
            type="button"
            onClick={toggleFull}
            className={cn(
              'flex min-h-11 shrink-0 items-center gap-2 border border-input px-3 text-report-small hover:bg-surface-secondary max-md:hidden',
              FOCUS,
            )}
          >
            {full ? (
              <Minimize2 aria-hidden="true" className="size-3.5" />
            ) : (
              <Maximize2 aria-hidden="true" className="size-3.5" />
            )}
            {full ? copy.exitFullScreen : copy.fullScreen}
          </button>
        </div>
        <div
          ref={frame}
          className="relative [--grid:color-mix(in_oklab,var(--color-chart-grid)_55%,transparent)] bg-[linear-gradient(var(--grid)_1px,transparent_1px),linear-gradient(90deg,var(--grid)_1px,transparent_1px)] bg-size-[32px_32px]"
          onPointerLeave={() => {
            setActive(null);
          }}
          onBlur={(event) => {
            // Focus that leaves the figure clears the active entity, as the pointer does.
            if (!event.currentTarget.contains(event.relatedTarget)) setActive(null);
          }}
        >
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            <Arrows />
            {links.map((link) => {
              const from = boxes.get(link.from);
              const to = boxes.get(link.to);
              if (from === undefined || to === undefined) return null;
              const on =
                active === null
                  ? CHAIN.has(keyOf(link))
                  : link.from === active || link.to === active;
              return (
                <path
                  key={`${link.from}-${link.relation}-${link.to}`}
                  d={curve(from, to)}
                  fill="none"
                  strokeWidth={(link.personal ? 1.25 : 1.5) + (on ? 0.75 : 0)}
                  strokeDasharray={dashOf(link)}
                  markerEnd={arrowOf(link)}
                  className={cn(
                    'transition-opacity duration-100',
                    link.proposed ? accent.stroke : 'stroke-foreground',
                    // On a phone, only the chain at rest or the links of the active entity show.
                    on ? 'opacity-100' : 'opacity-[0.04] max-md:hidden',
                  )}
                />
              );
            })}
          </svg>
          {BANDS.map((band, index) => {
            const members = entities.filter((one) => one.band === index);
            const placed = members.filter((one) => one.unnamedOwner === undefined);
            const rows = [...new Set(placed.map((one) => one.depth))].sort((a, b) => a - b);
            const owners = [...new Set(members.flatMap((one) => one.unnamedOwner ?? []))];
            const open = openBands.has(index);
            const order = [
              ...rows.flatMap((row) => placed.filter((one) => one.depth === row)),
              ...owners.flatMap((owner) => members.filter((one) => one.unnamedOwner === owner)),
            ];
            // The entities of the chain at rest show first on a phone; the order on the page stays.
            const first = [...order].sort(
              (a, b) => Number(chainNodes.has(b.id)) - Number(chainNodes.has(a.id)),
            );
            const shut = new Set(open ? [] : first.slice(PHONE_FIRST).map((one) => one.id));
            return (
              <section
                key={band}
                aria-label={english(band)}
                className={cn(
                  'relative border-t border-border pt-3 pb-6 first:border-foreground',
                  full ? 'md:pb-4' : 'md:pb-8',
                )}
              >
                <h4 className="mb-3 flex items-baseline gap-2 font-mono text-report-label uppercase text-label md:mb-4">
                  <span className="tabular-nums text-foreground">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1">{english(band)}</span>
                  <span className="tabular-nums">{members.length}</span>
                </h4>
                <div className={cn('space-y-3', full ? 'md:space-y-5' : 'md:space-y-10')}>
                  {rows.map((row) => (
                    <div key={row} className="flex flex-wrap gap-1 md:gap-3">
                      {placed
                        .filter((one) => one.depth === row)
                        .map((one) => chip(one, shut.has(one.id)))}
                    </div>
                  ))}
                  {owners.map((owner) => {
                    const held = members.filter((one) => one.unnamedOwner === owner);
                    return (
                      <div
                        key={owner}
                        className={cn(
                          'border border-dashed border-signal/70 bg-background p-2 md:p-4',
                          held.every((one) => shut.has(one.id)) && 'max-md:hidden',
                        )}
                      >
                        <p className="mb-2 font-mono text-report-label text-label md:mb-3">
                          <span className={accent.text}>{english(owner)}</span> ·{' '}
                          {held.length > 1
                            ? english(
                                'possède ou exploite les navires de {n} armateurs ou gestionnaires :',
                              ).replace('{n}', String(held.length))
                            : english('propriétaire inconnu')}
                        </p>
                        <div className="flex flex-wrap gap-1 md:gap-2">
                          {held.map((one) => chip(one, shut.has(one.id)))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {order.length > PHONE_FIRST ? (
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => {
                      const next = new Set(openBands);
                      if (open) next.delete(index);
                      else next.add(index);
                      setOpenBands(next);
                    }}
                    className={cn(
                      'mt-2 flex min-h-11 w-full items-center justify-between border-t border-divider font-mono text-report-label uppercase text-muted-foreground md:hidden',
                      FOCUS,
                    )}
                  >
                    {open
                      ? copy.fewer
                      : copy.more.replace('{n}', String(order.length - PHONE_FIRST))}
                    <ChevronDown
                      aria-hidden="true"
                      className={cn('size-4 transition-transform', open && 'rotate-180')}
                    />
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
        {/* No live region: the table below gives the same links, so focus does not read them out. */}
        {active === null ? null : (
          <div className="border-t border-foreground pt-3 text-report-small">
            <p>
              {nameOf.get(active)}{' '}
              <span className="font-mono text-report-label text-label tabular-nums">
                · {own.length} {copy.links}
              </span>
            </p>
            <ul className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">
              {own.map((link) => (
                <li key={`${link.from}-${link.relation}-${link.to}`} className="break-words">
                  {link.from === active ? '' : `${nameOf.get(link.from) ?? ''} `}
                  <span className="font-mono text-report-label text-label">
                    {link.relation}
                    {link.share === '' ? '' : ` ${link.share}`}
                  </span>
                  {link.to === active ? '' : ` ${nameOf.get(link.to) ?? ''}`}
                  <span
                    className={cn(
                      'ml-2 font-mono text-report-label',
                      link.proposed ? accent.text : 'text-label',
                    )}
                  >
                    {link.state}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <details className="group mt-6 border-y border-foreground">
        <summary
          className={cn(
            'flex min-h-12 cursor-pointer list-none items-center gap-3 py-2 text-report-small [&::-webkit-details-marker]:hidden',
            FOCUS,
          )}
        >
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-open:rotate-180"
          />
          <span className="min-w-0 flex-1">{copy.table}</span>
          <span className="font-mono text-report-label text-label tabular-nums uppercase">
            {copy.rows.replace('{n}', String(links.length))}
          </span>
        </summary>
        <div className="mb-4 overflow-x-auto" tabIndex={0} role="region" aria-label={copy.table}>
          <table className="w-full min-w-[40rem] border-collapse text-left text-report-small">
            <thead>
              <tr className="border-b border-border font-mono text-report-label uppercase text-label">
                {Object.values(copy.columns).map((column) => (
                  <th key={column} scope="col" className="py-2 pr-4 font-normal">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {links.map((link) => (
                <tr
                  key={`${link.from}-${link.relation}-${link.to}`}
                  className="border-b border-divider align-top"
                >
                  <td className="py-2 pr-4">{nameOf.get(link.from)}</td>
                  <td className="py-2 pr-4 font-mono text-report-label">{link.relation}</td>
                  <td className="py-2 pr-4 font-mono text-report-label">{link.share}</td>
                  <td className="py-2 pr-4">{nameOf.get(link.to)}</td>
                  <td
                    className={cn(
                      'py-2 font-mono text-report-label',
                      link.proposed ? accent.text : 'text-label',
                    )}
                  >
                    {link.state}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** One link mark of the print figure: the line style of the web figure, at the size of a word. */
function Mark({ link }: { readonly link: Pick<Link, 'personal' | 'proposed'> }) {
  return (
    <svg aria-hidden="true" width="14" height="6" className="inline-block shrink-0">
      <line
        x1="0"
        y1="3"
        x2="13"
        y2="3"
        strokeWidth={link.personal ? 1 : 1.25}
        strokeDasharray={link.personal ? '1 2' : link.proposed ? '3 2' : undefined}
        markerEnd={arrowOf(link)}
        className={link.proposed ? accent.stroke : 'stroke-foreground'}
      />
    </svg>
  );
}

/** Figure 12 for the paper report: the same four bands, links, shares, states and unknown-owner
 * box as the web figure, as lines of text. The web figure is too tall for one printed page. */
export function OwnershipPrintFigure() {
  const { figureTexts } = useContent();
  const { entities, links, english } = useMemo(() => {
    const data: Readonly<Partial<Record<string, string>>> = figureTexts.dataLabels;
    const figure: Readonly<Partial<Record<string, string>>> = figureTexts.figures['12'].labels;
    const label = (french: string): string => data[french] ?? figure[french] ?? french;
    return { ...ownershipGraph(figures.f12, label), english: label };
  }, [figureTexts]);
  const byId = new Map(entities.map((one) => [one.id, one]));
  const name = (id: string) => byId.get(id)?.name ?? '';
  return (
    <div data-print-figure className="relative w-[640px] text-[8.5px] leading-[9.5px]">
      {/* The arrowheads of the marks below. */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <Arrows />
      </svg>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        {LEGEND.filter((item) => !item.proposed || links.some((link) => link.proposed)).map(
          (item) => (
            <li key={item.key} className="flex items-center gap-1">
              <Mark link={{ personal: item.dash === '1 3', proposed: item.proposed }} />
              {english(item.key)}
            </li>
          ),
        )}
        <li className="flex items-center gap-1">
          <span aria-hidden="true" className="h-2 w-4 border border-dashed border-signal/70" />
          {english('propriétaire inconnu')}
        </li>
      </ul>
      {BANDS.map((band, index) => {
        const members = entities.filter((one) => one.band === index);
        const owners = members
          .filter((one) => links.some((link) => link.from === one.id))
          .sort((a, b) => a.depth - b.depth);
        const boxes = [...new Set(members.flatMap((one) => one.unnamedOwner ?? []))];
        return (
          <section key={band} className="border-t border-foreground pt-1 pb-1.5">
            <h4 className="m-0 mb-1 flex gap-2 font-mono text-[8px] uppercase text-label">
              <span className="text-foreground">{String(index + 1).padStart(2, '0')}</span>
              <span className="flex-1">{english(band)}</span>
              <span>{members.length}</span>
            </h4>
            <div className="columns-2 gap-4">
              {owners.map((owner) => (
                <div key={owner.id} className="mb-px break-inside-avoid">
                  <div className="flex items-baseline gap-1">
                    <EntityGlyph type={typeOf(owner.id)} size={7} className="shrink-0" />
                    <span>{owner.name}</span>
                    <span className="font-mono text-[7.5px] text-muted-foreground">
                      {owner.kind}
                    </span>
                  </div>
                  {links
                    .filter((link) => link.from === owner.id)
                    .map((link) => (
                      <div key={`${link.relation}-${link.to}`} className="pl-6 -indent-4">
                        <Mark link={link} />{' '}
                        <span className="font-mono text-[7.5px] text-label">
                          {link.relation}
                          {link.share === '' ? '' : ` ${link.share}`}
                        </span>{' '}
                        <span>
                          {name(link.to)}{' '}
                          <span
                            className={cn(
                              'font-mono text-[7.5px]',
                              link.proposed ? accent.text : 'text-label',
                            )}
                          >
                            {link.state}
                          </span>
                        </span>
                      </div>
                    ))}
                </div>
              ))}
            </div>
            {boxes.map((box) => {
              const held = members.filter((one) => one.unnamedOwner === box);
              return (
                <div key={box} className="mt-1 border border-dashed border-signal/70 p-1.5">
                  <div className="mb-1 font-mono text-[7.5px] text-label">
                    <span className={accent.text}>{english(box)}</span> ·{' '}
                    {held.length > 1
                      ? english(
                          'possède ou exploite les navires de {n} armateurs ou gestionnaires :',
                        ).replace('{n}', String(held.length))
                      : english('propriétaire inconnu')}
                  </div>
                  <ul className={cn(held.length > 1 && 'grid grid-cols-4 gap-x-2')}>
                    {held.map((one) => (
                      <li key={one.id}>
                        {one.name}{' '}
                        <span className="font-mono text-[7.5px] text-muted-foreground">
                          {one.holding ?? one.kind}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
