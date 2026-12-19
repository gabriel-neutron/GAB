import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import groups from '../../data/ownership-groups.json';
import { CLOSE_DELAY } from '../../node-ref';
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
const KEY_TOP = H - 158;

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

/** One group of figure 12. Hover, keyboard focus, Enter, Space or a tap shows a card with the
 * counts of the group. A mouse click keeps the card that the hover opened. The marks and the
 * label inside are the face of the button. */
function Sector({
  group,
  share,
  hit,
  children,
}: {
  readonly group: Group;
  readonly share: string;
  /** The outline of the sector with its marks, so a pointer anywhere on it opens the card. */
  readonly hit: string;
  readonly children: ReactNode;
}) {
  const words = useContent().ownershipUi.state;
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const pointer = useRef('');
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // A scroll moves the sector away from the pointer or the finger, so the card closes.
  useEffect(() => {
    if (!open) return undefined;
    const close = () => {
      setOpen(false);
    };
    window.addEventListener('scroll', close, { passive: true, once: true });
    return () => {
      window.removeEventListener('scroll', close);
    };
  }, [open]);
  const hold = (event: { pointerType: string }) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    setOpen(true);
  };
  const release = (event: { pointerType: string }) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setOpen(false);
    }, CLOSE_DELAY);
  };
  const counts = groupCounts(group);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <g
          role="button"
          tabIndex={0}
          aria-label={`${group.group}: ${String(counts.total)} ${words.entities}`}
          className="cursor-pointer outline-none [&:focus-visible>path:first-child]:stroke-ring [&:focus-visible>path:first-child]:stroke-2"
          onPointerEnter={hold}
          onPointerLeave={release}
          onPointerDown={(event) => {
            pointer.current = event.pointerType;
          }}
          onFocus={(event) => {
            // A press also gives focus; only a focus from the keyboard opens the card here.
            if (event.currentTarget.matches(':focus-visible')) setOpen(true);
          }}
          onBlur={() => {
            setOpen(false);
          }}
          onClick={(event) => {
            // The card does not toggle by itself: a mouse keeps it open, and a tap toggles it.
            event.preventDefault();
            if (pointer.current !== 'mouse') setOpen((was) => !was);
            pointer.current = '';
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            setOpen((was) => !was);
          }}
        >
          <path d={hit} className="fill-transparent stroke-none" />
          {children}
        </g>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        collisionPadding={16}
        className="w-[min(20rem,calc(100vw-2rem))] text-body-sm"
        onPointerEnter={hold}
        onPointerLeave={release}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
        }}
      >
        <p className="font-mono font-bold">{group.group}</p>
        {share === '' ? null : (
          <p className="text-muted-foreground">
            {words.share}: {share}
          </p>
        )}
        <p className="mt-2">
          {String(counts.total)} {words.entities}, {String(counts.listed)} {words.onList}
        </p>
        <ul className="mt-2 space-y-0.5">
          {counts.kinds.map(({ shape, n, listed }) => (
            <li key={shape} className="flex justify-between gap-3">
              <span>{words.kinds[shape]}</span>
              <span className="font-mono whitespace-nowrap tabular-nums">
                {String(n)}
                {listed > 0 ? ` (${String(listed)} ${words.listedShort})` : ''}
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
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
  return (
    <div>
      <svg
        viewBox={`0 ${String(TOP)} ${String(W)} ${String(H - TOP)}`}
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
          if (width > 85 || g.group === 'Transneft' || g.group === 'Sovcomflot') {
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
            <Sector key={g.group} group={g} share={share} hit={band(RING[0], rim + 8, a1, a2)}>
              <path
                d={band(RING[0], RING[1], a1, a2)}
                className="fill-background stroke-foreground"
                strokeWidth={1}
              />
              {marks.map(({ kind, listed }, j) => {
                const [x, y] = places[j] ?? [CX, CY];
                return (
                  <g key={j} opacity={listed ? 1 : PALE}>
                    <Mark x={x} y={y} shape={SHAPE[kind]} filled={listed} />
                  </g>
                );
              })}
              {label}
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
          <line
            x1={40}
            y1={KEY_TOP}
            x2={W - 40}
            y2={KEY_TOP}
            className="stroke-foreground"
            strokeWidth={1}
          />
          {/* Left: the kinds of entities. Right: what a filled and a pale mark mean. */}
          {LEGEND.map((shape, i) => {
            const x = 40 + Math.floor(i / 4) * 250;
            const y = KEY_TOP + 40 + (i % 4) * 30;
            return (
              <g key={shape}>
                <Mark x={x + 9} y={y - 4} shape={shape} size={17} />
                <text x={x + 30} y={y} fontSize={13} className="fill-foreground">
                  {words.kinds[shape]}
                </text>
              </g>
            );
          })}
          {/* shortcut: the divider and the right column suppose two legend columns of four (8 kinds),
            move them if a kind is added. */}
          <line
            x1={560}
            y1={KEY_TOP + 20}
            x2={560}
            y2={H - 20}
            className="stroke-muted-foreground"
            strokeWidth={0.6}
          />
          {[
            { filled: true, lines: words.listed },
            { filled: false, lines: words.unlisted },
          ].map(({ filled, lines }, i) => {
            const y = KEY_TOP + 40 + i * 60;
            return (
              <g key={String(filled)}>
                <g opacity={filled ? 1 : PALE}>
                  <Mark x={589} y={y - 4} shape="company" size={17} filled={filled} />
                </g>
                <text fontSize={13} className="fill-foreground">
                  {lines.map((line, n) => (
                    <tspan key={line} x={610} y={y + n * 18}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <table className="sr-only">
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
                  {String((g.kinds[shape] ?? 0) + (shape === 'refinery' ? (g.kinds.lng ?? 0) : 0))}
                </td>
              ))}
              <td>{String(Object.values(g.listed).reduce((sum, n) => sum + n, 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
