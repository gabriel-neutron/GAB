import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import groups from '../../data/ownership-groups.json';
import { cn } from '@/shared/lib/utils';
import { useNarrowScreen } from '@/shared/narrow-screen';
import { useContent } from '../../use-content';

export type Kind =
  'refinery' | 'lng' | 'terminal' | 'pipeline' | 'field' | 'site' | 'vessel' | 'bank' | 'company';
interface Group {
  readonly group: string;
  readonly layer: string;
  readonly kinds: Readonly<Partial<Record<Kind, number>>>;
  /** How many entities of each kind are on at least one sanctions list (US, EU or UK). */
  readonly listed: Readonly<Partial<Record<Kind, number>>>;
}
export const stateGroups = groups as readonly Group[];

// The marks of a sector go from the ring outwards in this order: the plants first, the companies last.
const ORDER: readonly Kind[] = [
  'refinery',
  'lng',
  'terminal',
  'pipeline',
  'field',
  'site',
  'vessel',
  'bank',
  'company',
];
// One shape for each kind, so that the figure reads with no colour. An LNG plant takes the shape of
// a refinery.
type Shape = Exclude<Kind, 'lng'>;
const SHAPE: Readonly<Record<Kind, Shape>> = {
  ...Object.fromEntries(ORDER.map((k) => [k, k])),
  lng: 'refinery',
} as Record<Kind, Shape>;
export const LEGEND: readonly Shape[] = [
  'company',
  'field',
  'bank',
  'vessel',
  'pipeline',
  'refinery',
  'site',
  'terminal',
];

type Point = readonly [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const path = (points: readonly Point[], x: number, y: number, k: number) =>
  `M${points.map(([a, b]) => `${(x + a * k).toFixed(1)},${(y + b * k).toFixed(1)}`).join(' L')} Z`;

/** One mark, centred on (x, y). A circle or a square is filled for an entity on a sanctions list;
 * the other shapes are always solid, and only the tone (dark or pale) shows the list. */
export function Mark({
  x,
  y,
  shape,
  size = 13.5,
  filled = false,
}: {
  readonly x: number;
  readonly y: number;
  readonly shape: Shape;
  readonly size?: number;
  readonly filled?: boolean;
}) {
  const inside = filled ? 'fill-foreground stroke-foreground' : 'fill-background stroke-foreground';
  const k = size / 14;
  const p = (points: readonly Point[]) => (
    <path d={path(points, x, y, k)} className="fill-foreground" />
  );
  switch (shape) {
    case 'company':
      return <circle cx={x} cy={y} r={4.8 * k} className={inside} strokeWidth={1.1} />;
    case 'site':
      return (
        <rect
          x={x - 4.3 * k}
          y={y - 4.3 * k}
          width={8.6 * k}
          height={8.6 * k}
          className={inside}
          strokeWidth={1.1}
        />
      );
    case 'field':
      return p([
        [0, -6.5],
        [2.6, -2.6],
        [4.2, 0.6],
        [4.2, 2.4],
        [3.2, 4.6],
        [1.4, 5.8],
        [0, 6],
        [-1.4, 5.8],
        [-3.2, 4.6],
        [-4.2, 2.4],
        [-4.2, 0.6],
        [-2.6, -2.6],
      ]);
    case 'refinery':
      return p([
        [-6.5, 6],
        [-6.5, -1],
        [-2.5, -3.5],
        [-2.5, -1],
        [1.5, -3.5],
        [1.5, -1],
        [2.8, -1],
        [2.8, -6.5],
        [5.6, -6.5],
        [5.6, 6],
      ]);
    case 'vessel':
      return (
        <g>
          {p([
            [-7, 0.5],
            [4.6, 0.5],
            [7, -1.6],
            [5.4, 4],
            [-6.2, 4],
          ])}
          {p(rect(-6, 0.6, -2.8, -3.8))}
          {p(rect(-5.2, -3.8, -4, -5.8))}
        </g>
      );
    case 'pipeline':
      return (
        <g>
          {p(rect(-7, -1.7, 7, 1.7))}
          {p(rect(-4.4, -3.6, -2.8, 3.6))}
          {p(rect(2.8, -3.6, 4.4, 3.6))}
        </g>
      );
    case 'bank':
      return (
        <g>
          {p([
            [0, -6.8],
            [7, -3.2],
            [-7, -3.2],
          ])}
          {p(rect(-7, 4.6, 7, 6.6))}
          {[-6, -1.1, 3.8].map((c) => (
            <path
              key={c}
              d={path(rect(c, -2.2, c + 2.2, 3.8), x, y, k)}
              className="fill-foreground"
            />
          ))}
        </g>
      );
    case 'terminal': {
      const q = (a: number, b: number) => `${(x + a * k).toFixed(1)},${(y + b * k).toFixed(1)}`;
      return (
        <g className="fill-none stroke-foreground" strokeWidth={1.43 * k} strokeLinecap="round">
          <circle cx={x} cy={y - 5 * k} r={1.5 * k} />
          <path
            d={`M${q(0, -3.5)} L${q(0, 6)} M${q(-3.2, -1.8)} L${q(3.2, -1.8)} M${q(-5.6, 1.6)} Q${q(-4.5, 6.4)} ${q(0, 6.2)} Q${q(4.5, 6.4)} ${q(5.6, 1.6)}`}
          />
        </g>
      );
    }
  }
}

const W = 1100;
const H = 1000;
// The marks start under this line: the space above it stays empty.
const TOP = 110;
const CX = 540;
const CY = 460;
const total = (g: Group) => Object.values(g.kinds).reduce((sum, n) => sum + n, 0);
const polar = (r: number, a: number): Point => [CX + r * Math.sin(a), CY - r * Math.cos(a)];
/** The name of a narrow sector on a phone: inside the ring, along the radius, never upside down. */
function Radial({ a, text }: { readonly a: number; readonly text: string }) {
  const [x, y] = polar((RING[0] + RING[1]) / 2 + 6, a);
  const turn = (a * 180) / Math.PI - 90 + (Math.sin(a) < 0 ? 180 : 0);
  return (
    <text
      x={x}
      y={y}
      transform={`rotate(${String(turn)} ${String(x)} ${String(y)})`}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={10}
      fontWeight={700}
      className={cn(MONO, 'fill-foreground')}
    >
      {text}
    </text>
  );
}
function band(r1: number, r2: number, a1: number, a2: number) {
  const [x1, y1] = polar(r2, a1);
  const [x2, y2] = polar(r2, a2);
  const [x3, y3] = polar(r1, a2);
  const [x4, y4] = polar(r1, a1);
  const large = a2 - a1 > Math.PI ? 1 : 0;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} A${String(r2)},${String(r2)} 0 ${String(large)} 1 ${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} A${String(r1)},${String(r1)} 0 ${String(large)} 0 ${x4.toFixed(1)},${y4.toFixed(1)} Z`;
}

/** The angle of each sector: one gap between groups, a wider gap between layers. */
export function sectors(list: readonly Group[]): readonly (readonly [number, number])[] {
  const layers = new Set(list.map((g) => g.layer)).size;
  const full = 2 * Math.PI - 0.03 * list.length - 0.11 * layers;
  const sum = list.reduce((s, g) => s + total(g), 0);
  // shortcut: a small group gets a minimum angle, so its marks do not run out in one long column;
  // a fixed minimum works for nine groups, recompute it if the groups change a lot.
  const MIN = 0.19;
  const small = new Set(list.filter((g) => (full * total(g)) / sum < MIN).map((g) => g.group));
  const rest = full - MIN * small.size;
  const restSum = list.reduce((s, g) => s + (small.has(g.group) ? 0 : total(g)), 0);
  let a = 0;
  let previous: string | undefined;
  return list.map((g) => {
    if (previous !== undefined && g.layer !== previous) a += 0.11;
    const span = small.has(g.group) ? MIN : (rest * total(g)) / restSum;
    const sector = [a, a + span] as const;
    a += span + 0.03;
    previous = g.layer;
    return sector;
  });
}

const MONO = 'font-mono';
const RING = [70, 178] as const;
const FIRST = 194;
const STEP = 15;
// The tone of an entity that is on no list.
const PALE = 0.35;
// The chart ends here; the key is HTML beside or under it.
const BOTTOM = H - 225;

/** The place of each mark of a sector, row by row from the ring outwards. Each row holds as many
 * marks as its own arc holds at one step apart, so no two marks touch. The inner rows are on a
 * shorter arc, so they hold fewer marks. The last row is centred in the sector. */
export function markPlaces(
  count: number,
  a1: number,
  a2: number,
): { readonly places: readonly Point[]; readonly rows: number } {
  const span = a2 - a1;
  const places: Point[] = [];
  let rows = 0;
  while (places.length < count) {
    const radius = FIRST + rows * STEP;
    const room = Math.max(1, Math.floor((span * radius) / STEP));
    const n = Math.min(room, count - places.length);
    for (let c = 0; c < n; c += 1) {
      places.push(polar(radius, a1 + span / 2 + ((c - (n - 1) / 2) * span) / room));
    }
    rows += 1;
  }
  return { places, rows };
}

/** The one card of figure 12: the group, and the mark under the pointer if there is one. */
interface Tip {
  readonly index: number;
  readonly mark?: { readonly kind: Kind; readonly listed: boolean } | undefined;
}

/** One group of figure 12, as a button for the keyboard. The figure, not the sector, shows the
 * card, so only one card is open at a time. */
function Sector({
  group,
  index,
  hit,
  onKey,
  children,
}: {
  readonly group: Group;
  readonly index: number;
  /** The outline of the sector with its marks, so a pointer anywhere on it finds the group. */
  readonly hit: string;
  readonly onKey: (index: number, event: KeyboardEvent<SVGGElement> | null) => void;
  readonly children: ReactNode;
}) {
  const words = useContent().ownershipUi.state;
  const counts = groupCounts(group);
  return (
    <g
      role="button"
      tabIndex={0}
      data-group={index}
      aria-label={`${group.group}: ${String(counts.total)} ${words.entities}`}
      className="cursor-pointer outline-none [&:focus-visible>path:first-child]:stroke-ring [&:focus-visible>path:first-child]:stroke-2"
      onFocus={(event) => {
        // A press also gives focus; only a focus from the keyboard opens the card here.
        if (event.currentTarget.matches(':focus-visible')) onKey(index, null);
      }}
      onKeyDown={(event) => {
        onKey(index, event);
      }}
    >
      <path d={hit} className="fill-transparent stroke-none" />
      {children}
    </g>
  );
}

/** The place of the card: 16 px from the pointer, on the side with room, and 8 px inside each
 * edge of the screen. */
export function placeCard(x: number, y: number, w: number, h: number, vw: number, vh: number) {
  const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
  const left = x + 16 + w > vw - 8 ? x - 16 - w : x + 16;
  const top = y + 16 + h > vh - 8 ? y - 16 - h : y + 16;
  return { left: clamp(left, vw - w), top: clamp(top, vh - h) };
}

/** The next card: the same object when the pointer stays on the same group and mark, so a move
 * of the pointer does not draw the figure again. */
export function nextTip(was: Tip | null, next: Tip | null): Tip | null {
  if (was === null || next === null) return next;
  const same =
    was.index === next.index &&
    was.mark?.kind === next.mark?.kind &&
    was.mark?.listed === next.mark?.listed;
  return same ? was : next;
}

/** The card: the counts of the group, or the kind and the status of one mark. The figure moves
 * it with the pointer, with no new render. */
function Card({
  tip,
  onClose,
  box,
  place,
}: {
  readonly tip: Tip;
  readonly onClose: () => void;
  readonly box: RefObject<HTMLDivElement | null>;
  readonly place: () => void;
}) {
  const words = useContent().ownershipUi.state;
  const group = stateGroups[tip.index];
  useEffect(() => {
    // A scroll moves the figure away from the pointer or the finger, so the card closes.
    window.addEventListener('scroll', onClose, { passive: true, once: true });
    return () => {
      window.removeEventListener('scroll', onClose);
    };
  }, [onClose]);
  useLayoutEffect(place, [place, tip]);
  if (group === undefined) return null;
  const share = words.shares[group.group as keyof typeof words.shares];
  const counts = groupCounts(group);
  const shape = tip.mark ? SHAPE[tip.mark.kind] : undefined;
  return createPortal(
    <div
      ref={box}
      role="tooltip"
      style={{ position: 'fixed', left: 0, top: 0 }}
      className="pointer-events-none z-50 w-[min(20rem,calc(100vw-1rem))] rounded-sm border border-border bg-popover p-4 text-body-sm text-popover-foreground shadow-(--shadow-hairline)"
    >
      <p className="font-mono font-bold">{group.group}</p>
      {shape === undefined || tip.mark === undefined ? (
        <>
          {share === '' ? null : (
            <p className="text-muted-foreground">
              {words.share}: {share}
            </p>
          )}
          <p className="mt-2">
            {String(counts.total)} {words.entities}, {String(counts.listed)} {words.onList}
          </p>
          <ul className="mt-2 space-y-0.5">
            {counts.kinds.map(({ shape: kind, n, listed }) => (
              <li key={kind} className="flex justify-between gap-3">
                <span>{words.kinds[kind]}</span>
                <span className="font-mono whitespace-nowrap tabular-nums">
                  {String(n)}
                  {listed > 0 ? ` (${String(listed)} ${words.listedShort})` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mt-1">{words.one[shape]}</p>
          <p className={tip.mark.listed ? 'mt-1 font-bold' : 'mt-1 text-muted-foreground'}>
            {tip.mark.listed ? words.markListed : words.markUnlisted}
          </p>
        </>
      )}
    </div>,
    document.body,
  );
}

/** The counts that the card of a group gives: the total, the listed, and each shape of the
 * legend with its count. An LNG plant counts with the refineries, as in the legend. */
export function groupCounts(group: Group) {
  const kinds = LEGEND.map((shape) => {
    const of = (record: Readonly<Partial<Record<Kind, number>>>) =>
      (record[shape] ?? 0) + (shape === 'refinery' ? (record.lng ?? 0) : 0);
    return { shape, n: of(group.kinds), listed: of(group.listed) };
  }).filter(({ n }) => n > 0);
  return {
    total: total(group),
    listed: Object.values(group.listed).reduce((sum, n) => sum + n, 0),
    kinds,
  };
}

/** Figure 12: the Russian State at the centre, its nine groups in a ring with the State share under
 * each name, and one mark for each entity of the record that is linked to a group. The table under
 * the chart gives the same counts in words. */
export function StateFigure() {
  const { ownershipUi } = useContent();
  const words = ownershipUi.state;
  const angles = sectors(stateGroups);
  const [tip, setTip] = useState<Tip | null>(null);
  const narrow = useNarrowScreen();
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const place = useCallback(() => {
    const card = box.current;
    if (card === null) return;
    const { left, top } = placeCard(
      at.current.x,
      at.current.y,
      card.offsetWidth,
      card.offsetHeight,
      window.innerWidth,
      window.innerHeight,
    );
    card.style.left = `${String(left)}px`;
    card.style.top = `${String(top)}px`;
  }, []);
  const open = tip !== null;
  const close = useCallback(() => {
    setTip(null);
  }, []);
  // A tap outside the figure closes the card that a tap opened.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: globalThis.PointerEvent) => {
      if (!svg.current?.contains(event.target as Node)) setTip(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const target = event.target as Element;
    const sector = target.closest('[data-group]');
    if (sector === null) {
      setTip(null);
      return;
    }
    const mark = target.closest('[data-kind]');
    at.current = { x: event.clientX, y: event.clientY };
    setTip((was) =>
      nextTip(was, {
        index: Number(sector.getAttribute('data-group')),
        mark:
          mark === null
            ? undefined
            : {
                kind: mark.getAttribute('data-kind') as Kind,
                listed: mark.getAttribute('data-listed') === '1',
              },
      }),
    );
    place();
  };
  const key = (index: number, event: KeyboardEvent<SVGGElement> | null) => {
    if (event !== null && event.key === 'Escape') {
      setTip(null);
      return;
    }
    if (event !== null && event.key !== 'Enter' && event.key !== ' ') return;
    event?.preventDefault();
    const area = (
      event?.currentTarget ?? svg.current?.querySelector(`[data-group="${String(index)}"]`)
    )?.getBoundingClientRect();
    if (area === undefined) return;
    at.current = { x: area.left + area.width / 2, y: area.top + area.height / 2 };
    setTip((was) => (event !== null && was?.index === index ? null : { index }));
  };
  return (
    <div>
      {tip === null ? null : <Card tip={tip} onClose={close} box={box} place={place} />}
      <svg
        ref={svg}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse') point(event);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setTip(null);
        }}
        onPointerDown={(event) => {
          if (event.pointerType !== 'mouse') point(event);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setTip(null);
        }}
        viewBox={
          narrow
            ? `${String(CX - RING[1] - 4)} ${String(CY - RING[1] - 4)} ${String(2 * RING[1] + 8)} ${String(2 * RING[1] + 8)}`
            : `0 ${String(TOP)} ${String(W)} ${String(BOTTOM - TOP)}`
        }
        className="block h-auto w-full bg-muted"
        role="group"
        aria-label={words.figure}
      >
        {stateGroups.map((g, index) => {
          const [a1, a2] = angles[index] ?? [0, 0];
          const span = a2 - a1;
          const share = words.shares[g.group as keyof typeof words.shares];
          // In each kind, the entities on a list come first.
          const marks = ORDER.flatMap((kind) => {
            const listed = g.listed[kind] ?? 0;
            return Array.from({ length: g.kinds[kind] ?? 0 }, (_, i) => ({
              kind,
              listed: i < listed,
            }));
          });
          const { places, rows } = markPlaces(marks.length, a1, a2);
          const rim = FIRST + (rows - 1) * STEP + 10;
          const middle = (a1 + a2) / 2;
          const width = (span * (RING[0] + RING[1])) / 2;
          const tone = share.includes('%') ? 'fill-signal' : 'fill-muted-foreground';
          let label;
          const inside = width > 85 || g.group === 'Transneft' || g.group === 'Sovcomflot';
          if (inside) {
            const wide = width > 85;
            const [x, y] = polar((RING[0] + RING[1]) / 2 + (wide ? 4 : 8), middle);
            label = (
              <g textAnchor="middle" className={MONO}>
                <text
                  x={x}
                  y={y - (wide ? 3 : 2)}
                  fontSize={wide ? 13 : 10}
                  fontWeight={700}
                  className="fill-foreground"
                >
                  {g.group}
                </text>
                <text x={x} y={y + (wide ? 13 : 10)} fontSize={wide ? 12 : 9.5} className={tone}>
                  {share}
                </text>
              </g>
            );
          } else {
            // A narrow sector: a short leader beyond the marks, and the label after it.
            const [x1, y1] = polar(rim + 2, middle);
            const [x2, y2] = polar(rim + 22, middle);
            const right = Math.sin(middle) >= 0 || g.group === 'Central Bank';
            const tx = x2 + (right ? 5 : -5);
            label = (
              <g textAnchor={right ? 'start' : 'end'} className={MONO}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  className="stroke-foreground"
                  strokeWidth={0.9}
                />
                <text
                  x={tx}
                  y={y2 - 2}
                  fontSize={12.5}
                  fontWeight={700}
                  className="fill-foreground"
                >
                  {g.group}
                </text>
                <text x={tx} y={y2 + 13} fontSize={12} className={tone}>
                  {share}
                </text>
              </g>
            );
          }
          return (
            <Sector
              key={g.group}
              group={g}
              index={index}
              onKey={key}
              hit={band(RING[0], rim + 8, a1, a2)}
            >
              <path
                d={band(RING[0], RING[1], a1, a2)}
                className="fill-background stroke-foreground"
                strokeWidth={1}
              />
              {/* Under 768px the ring stands alone and fills the width: 625 marks on a phone
                  cannot be read, and the card of a sector gives its counts. */}
              <g display={narrow ? 'none' : undefined}>
                {marks.map(({ kind, listed }, j) => {
                  const [x, y] = places[j] ?? [CX, CY];
                  return (
                    <g key={j} data-kind={kind} data-listed={listed ? '1' : '0'}>
                      {/* A larger, clear target than the mark, so the card follows the pointer from mark to mark. */}
                      <circle cx={x} cy={y} r={STEP / 2} className="fill-transparent" />
                      <g opacity={listed ? 1 : PALE}>
                        <Mark x={x} y={y} shape={SHAPE[kind]} filled={listed} />
                      </g>
                    </g>
                  );
                })}
              </g>
              {narrow && !inside ? <Radial a={middle} text={g.group} /> : label}
            </Sector>
          );
        })}
        <g aria-hidden="true">
          <circle cx={CX} cy={CY} r={62} className="fill-foreground" />
          <g
            textAnchor="middle"
            fontSize={15}
            fontWeight={700}
            className={`${MONO} fill-background`}
          >
            <text x={CX} y={CY - 3}>
              {words.centre[0]}
            </text>
            <text x={CX} y={CY + 15}>
              {words.centre[1]}
            </text>
          </g>
        </g>
      </svg>
      {/* A caption of a table does not take the clip of its table: the wrapper hides both. */}
      <div className="sr-only">
        <table>
          <caption>{words.table}</caption>
          <thead>
            <tr>
              <th scope="col">{words.group}</th>
              <th scope="col">{words.share}</th>
              {LEGEND.map((shape) => (
                <th key={shape} scope="col">
                  {words.kinds[shape]}
                </th>
              ))}
              <th scope="col">{words.listed.join(' ')}</th>
            </tr>
          </thead>
          <tbody>
            {stateGroups.map((g) => (
              <tr key={g.group}>
                <th scope="row">{g.group}</th>
                <td>{words.shares[g.group as keyof typeof words.shares]}</td>
                {LEGEND.map((shape) => (
                  <td key={shape}>
                    {String(
                      (g.kinds[shape] ?? 0) + (shape === 'refinery' ? (g.kinds.lng ?? 0) : 0),
                    )}
                  </td>
                ))}
                <td>{String(Object.values(g.listed).reduce((sum, n) => sum + n, 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The key of figure 12: the kinds of entities, and what a filled and a pale mark mean. */
export function StateKey() {
  const words = useContent().ownershipUi.state;
  const icon = (shape: Shape, filled = false) => (
    <svg viewBox="-10 -10 20 20" width={17} height={17} aria-hidden="true" className="shrink-0">
      <Mark x={0} y={0} shape={shape} size={17} filled={filled} />
    </svg>
  );
  return (
    <div className="mt-4 grid gap-4 text-body-sm max-md:hidden lg:mt-0">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5">
        {LEGEND.map((shape) => (
          <li key={shape} className="flex items-center gap-2">
            {icon(shape)}
            {words.kinds[shape]}
          </li>
        ))}
      </ul>
      <ul className="grid gap-1.5">
        <li className="flex items-start gap-2">
          {icon('company', true)}
          <span>{words.listed.join(' ')}</span>
        </li>
        <li className="flex items-start gap-2">
          <span className="opacity-35">{icon('company')}</span>
          <span>{words.unlisted.join(' ')}</span>
        </li>
      </ul>
    </div>
  );
}
