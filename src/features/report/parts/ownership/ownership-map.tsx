// The canvas is an imperative adapter: no React state sits above it, and the panel, the search and
// the key beside it hold their own state. The page loads this file lazily, with its data.
import { useCallback, useRef, useState, type ReactNode } from 'react';
import file from '../../data/ownership-map.json';
import { FigureFrame } from '../../figure-frame';
import { useContent } from '../../use-content';
import { mountMapCanvas, type MapCanvas } from './ownership-canvas';
import { GLYPH, MapView, modelOf, type MapNode } from './ownership-map-model';

const model = modelOf(file);
/** The names for the search, each once. */
const LABELS = [...new Set(model.nodes.map((node) => node.label))];
/** The circles of the key, in the order of their colour; the first entity of a circle leads it. */
const heads = model.nodes.reduce<number[]>((list, node, at) => {
  if (node.circle >= 0 && list[node.circle] === undefined) list[node.circle] = at;
  return list;
}, []);
/** For each circle, its number of entities and the number on a sanctions list. */
const counts = heads.map((_, circle) => {
  const members = model.nodes.filter((node) => node.circle === circle);
  return { entities: members.length, listed: members.filter((node) => node.listed).length };
});
/** The colour of each circle, as the canvas draws it. */
const TINTS = [
  'var(--signal)',
  'var(--entity-vessel)',
  'var(--entity-company)',
  'var(--entity-legal-act)',
  'var(--entity-bank)',
  'var(--entity-facility)',
  'var(--entity-person)',
  'var(--entity-state-body)',
];
/** A list of the panel shows this many rows before "Show all". */
const ROWS = 8;
const fill = (text: string, values: Readonly<Record<string, string | number>>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all));
const tintOf = (node: MapNode | undefined) =>
  TINTS[node?.circle ?? -1] ?? 'var(--muted-foreground)';

function Mark({
  node,
  size = 16,
}: {
  readonly node: Pick<MapNode, 'kind' | 'listed'>;
  readonly size?: number;
}) {
  const company = node.kind === 'company';
  return (
    <svg viewBox="-8 -8 16 16" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path
        d={GLYPH[node.kind]}
        fill={company && !node.listed ? 'var(--background)' : 'currentColor'}
        stroke={company ? 'currentColor' : 'none'}
        strokeWidth={1.3}
        opacity={node.listed ? 1 : 0.45}
      />
    </svg>
  );
}

/** The whole ownership map: search, canvas, panel and key. */
export function OwnershipMap() {
  const ui = useContent().ownershipUi.map;
  const [view] = useState(() => new MapView(model));
  const handle = useRef<MapCanvas | undefined>(undefined);
  const [selected, setSelected] = useState<number | undefined>(undefined);
  const [shown, setShown] = useState(view.shown.size);
  const tip = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [missed, setMissed] = useState(false);

  const select = useCallback(
    (at: number | undefined, from: 'map' | 'list') => {
      if (at !== undefined && from === 'map' && (view.opened.has(at) || view.hidden(at) > 0))
        view.toggle(at);
      if (at !== undefined && from === 'list') {
        view.reveal(at);
        if (!view.opened.has(at)) view.toggle(at);
      }
      setSelected(at);
      setShown(view.shown.size);
      handle.current?.draw(at);
      if (at !== undefined && from === 'list') handle.current?.centre(at);
    },
    [view],
  );
  const canvasRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (canvas === null) return;
      const mounted = mountMapCanvas(
        canvas,
        model,
        view,
        (at) => {
          select(at, 'map');
        },
        (at, x, y) => {
          // The tooltip moves with the pointer: it is set on the element, with no new render.
          const box = tip.current;
          const node = at === undefined ? undefined : model.nodes[at];
          if (box === null) return;
          box.hidden = node === undefined;
          if (node === undefined) return;
          box.textContent = `${node.label} · ${ui.kinds[node.kind]}`;
          box.style.left = `${String(Math.min(x + 14, window.innerWidth - box.offsetWidth - 8))}px`;
          box.style.top = `${String(y + 14)}px`;
        },
      );
      handle.current = mounted;
      return () => {
        mounted.dispose();
        handle.current = undefined;
      };
    },
    [view, select, ui],
  );
  const find = (text: string) => {
    const wanted = text.trim().toLowerCase();
    if (wanted === '') return;
    const exact = model.nodes.findIndex((node) => node.label.toLowerCase() === wanted);
    const at =
      exact >= 0
        ? exact
        : model.nodes.findIndex((node) => node.label.toLowerCase().includes(wanted));
    setMissed(at < 0);
    if (at >= 0) select(at, 'list');
  };
  const control =
    'inline-flex h-8 min-w-8 items-center justify-center border border-input bg-background px-2 font-mono text-report-label outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

  return (
    <FigureFrame title={ui.title} sources={fill(ui.note, { release: model.release })}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
        <div className="min-w-0">
          <div className="relative">
            <canvas
              ref={canvasRef}
              aria-label={ui.title}
              className="block aspect-square max-h-[75svh] w-full touch-pan-y bg-muted/40 lg:aspect-auto lg:h-[640px] lg:max-h-none"
            />
            <div className="absolute top-2 right-2 flex gap-1">
              <button
                type="button"
                className={control}
                aria-label={ui.zoomIn}
                onClick={() => handle.current?.zoom(1.4)}
              >
                +
              </button>
              <button
                type="button"
                className={control}
                aria-label={ui.zoomOut}
                onClick={() => handle.current?.zoom(1 / 1.4)}
              >
                −
              </button>
              <button
                type="button"
                className={control}
                aria-label={ui.fit}
                onClick={() => handle.current?.fit()}
              >
                ⤢
              </button>
            </div>
            <p className="pointer-events-none absolute bottom-2 left-2 font-mono text-report-label text-muted-foreground">
              {fill(ui.shown, { shown, total: model.nodes.length })}
            </p>
          </div>
          <p className="mt-2 font-mono text-report-label text-muted-foreground">
            <span className="hidden pointer-fine:inline">{ui.hintMouse}</span>
            <span className="pointer-fine:hidden">{ui.hintTouch}</span>
          </p>
          <Key ui={ui} onSelect={(at) => select(at, 'list')} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:max-h-[640px] lg:overflow-y-auto lg:pr-1">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              find(query);
            }}
          >
            <input
              type="search"
              list="ownership-map-names"
              value={query}
              placeholder={ui.search}
              aria-label={ui.search}
              className="h-10 w-full border border-input bg-background px-3 text-report-small outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onChange={(event) => {
                setQuery(event.target.value);
                setMissed(false);
                if (model.nodes.some((node) => node.label === event.target.value))
                  find(event.target.value);
              }}
            />
            <datalist id="ownership-map-names">
              {LABELS.map((label) => (
                <option key={label} value={label} />
              ))}
            </datalist>
            {missed && <p className="mt-1 text-report-small text-muted-foreground">{ui.noMatch}</p>}
          </form>
          <Panel at={selected} ui={ui} onSelect={(at) => select(at, 'list')} />
        </div>
        <table className="sr-only">
          <caption>{ui.table}</caption>
          <thead>
            <tr>
              <th scope="col">{ui.tableCircle}</th>
              <th scope="col">{ui.tableEntities}</th>
              <th scope="col">{ui.tableListed}</th>
            </tr>
          </thead>
          <tbody>
            {heads.map((head, circle) => (
              <tr key={head}>
                <th scope="row">{model.nodes[head]?.label}</th>
                <td>{counts[circle]?.entities}</td>
                <td>{counts[circle]?.listed}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div
          ref={tip}
          role="tooltip"
          hidden
          className="pointer-events-none fixed z-50 max-w-[20rem] bg-foreground px-2 py-1 font-mono text-report-label text-background"
        />
      </div>
    </FigureFrame>
  );
}

type MapUi = ReturnType<typeof useContent>['ownershipUi']['map'];

/** The entity in the panel: its kind, its list status, its circle, and its links. */
function Panel({
  at,
  ui,
  onSelect,
}: {
  readonly at: number | undefined;
  readonly ui: MapUi;
  readonly onSelect: (at: number) => void;
}) {
  const node = at === undefined ? undefined : model.nodes[at];
  if (at === undefined || node === undefined)
    return <p className="text-report-small text-muted-foreground">{ui.empty}</p>;
  const links = (model.linksOf[at] ?? [])
    .map((row) => model.links[row])
    .filter((link) => link !== undefined);
  const owners = links.filter((link) => link.type === 'owns' && link.to === at);
  const holdings = links.filter((link) => link.type === 'owns' && link.from === at);
  const other = links.filter((link) => link.type !== 'owns');
  const head = heads[node.circle];
  return (
    <section key={at} aria-live="polite" className="border-t border-foreground pt-3">
      <h4 className="text-report-lead break-words">{node.label}</h4>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-report-small text-muted-foreground">
        <span className="inline-flex items-center gap-1" style={{ color: tintOf(node) }}>
          <Mark node={node} />
        </span>
        {ui.kinds[node.kind]} · {node.listed ? ui.listed : ui.unlisted}
      </p>
      {head !== undefined && (
        <p className="text-report-small text-muted-foreground">
          {fill(ui.circle, { name: model.nodes[head]?.label ?? '' })}
        </p>
      )}
      <Rows title={ui.owners} at={at} links={owners} ui={ui} onSelect={onSelect} />
      <Rows title={ui.holdings} at={at} links={holdings} ui={ui} onSelect={onSelect} />
      <Rows title={ui.other} at={at} links={other} ui={ui} onSelect={onSelect} named />
    </section>
  );
}

function Rows({
  title,
  at,
  links,
  ui,
  onSelect,
  named = false,
}: {
  readonly title: string;
  readonly at: number;
  readonly links: readonly (typeof model.links)[number][];
  readonly ui: MapUi;
  readonly onSelect: (at: number) => void;
  readonly named?: boolean;
}) {
  const [all, setAll] = useState(false);
  if (links.length === 0) return null;
  const rows: ReactNode[] = (all ? links : links.slice(0, ROWS)).map((link) => {
    const end = link.from === at ? link.to : link.from;
    const word =
      link.type in ui.relations ? ui.relations[link.type as keyof typeof ui.relations] : link.type;
    return (
      <li
        key={`${String(link.from)}-${String(link.to)}-${link.type}`}
        className="border-b border-border py-1.5"
      >
        <button
          type="button"
          className="w-full text-left text-report-small break-words underline decoration-dotted underline-offset-4 outline-none hover:text-signal focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => {
            onSelect(end);
          }}
        >
          {named && <span className="text-muted-foreground no-underline">{word} </span>}
          {model.nodes[end]?.label}
        </button>
        <span className="block font-mono text-report-label text-muted-foreground">
          {link.share !== '' && <span className="text-signal">{link.share} · </span>}
          {ui.checks[link.check]}
        </span>
      </li>
    );
  });
  return (
    <div className="mt-4">
      <h5 className="font-mono text-report-label text-muted-foreground">
        {title} ({links.length})
      </h5>
      <ul>{rows}</ul>
      {!all && links.length > ROWS && (
        <button
          type="button"
          className="mt-1 font-mono text-report-label underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => {
            setAll(true);
          }}
        >
          {fill(ui.all, { count: links.length })}
        </button>
      )}
    </div>
  );
}

/** The key: the marks on one line, and the circles as buttons that select their first entity. On a
 * narrow screen it stays closed, so the map keeps the room. */
function Key({ ui, onSelect }: { readonly ui: MapUi; readonly onSelect: (at: number) => void }) {
  const kinds = Object.keys(ui.kinds) as (keyof typeof ui.kinds)[];
  const body = (
    <div className="mt-2 flex flex-col gap-2 font-mono text-report-label text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {kinds.map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1.5 text-foreground">
            <Mark node={{ kind, listed: true }} size={14} />
            {ui.kinds[kind]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <Mark node={{ kind: 'company', listed: true }} size={14} />
          {ui.solid}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Mark node={{ kind: 'company', listed: false }} size={14} />
          {ui.pale}
        </span>
        <span>{ui.larger}</span>
        <span>{ui.owns}</span>
      </p>
      <p className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <span className="mr-2">{ui.circles}:</span>
        {heads.map((head, circle) => (
          <button
            key={head}
            type="button"
            title={model.nodes[head]?.label}
            className="inline-flex max-w-[14rem] items-center gap-1.5 border border-border px-1.5 py-0.5 text-foreground outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
            onClick={() => {
              onSelect(head);
            }}
          >
            <span className="size-2.5 shrink-0" style={{ background: TINTS[circle] }} />
            <span className="truncate">{model.nodes[head]?.label}</span>
          </button>
        ))}
      </p>
    </div>
  );
  return (
    <>
      <details className="mt-3 lg:hidden">
        <summary className="cursor-pointer font-mono text-report-label text-muted-foreground">
          {ui.key}
        </summary>
        {body}
      </details>
      <div className="mt-3 hidden lg:block">{body}</div>
    </>
  );
}
