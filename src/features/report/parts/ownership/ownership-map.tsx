// The canvas is an imperative adapter: no React state sits above it, and the layers over it (the
// key, the entity panel) hold their own state. The page loads this file lazily, with its data.
import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import file from '../../data/ownership-map.json';
import { FigureFrame } from '../../figure-frame';
import { useContent } from '../../use-content';
import { mountMapCanvas, type MapCanvas } from './ownership-canvas';
import { GLYPH, MapView, modelOf, type MapNode } from './ownership-map-model';

const model = modelOf(file);
/** The names for the search of the key, each once. */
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

/** The whole ownership map. Nothing stands under it: the kinds, the controls and the count stand
 * over the canvas, and the key and the panel of an entity open as layers over it. */
export function OwnershipMap() {
  const ui = useContent().ownershipUi.map;
  const [view] = useState(() => new MapView(model));
  const handle = useRef<MapCanvas | undefined>(undefined);
  const [selected, setSelected] = useState<number | undefined>(undefined);
  const [keyOpen, setKeyOpen] = useState(false);
  const [shown, setShown] = useState(view.shown.size);
  const tip = useRef<HTMLDivElement>(null);
  const keyButton = useRef<HTMLButtonElement>(null);
  const layerId = useId();

  const select = useCallback(
    (at: number | undefined, from: 'map' | 'list') => {
      if (at !== undefined && from === 'map' && (view.opened.has(at) || view.hidden(at) > 0))
        view.toggle(at);
      if (at !== undefined && from === 'list') {
        view.reveal(at);
        if (!view.opened.has(at)) view.toggle(at);
      }
      setSelected(at);
      if (at !== undefined) setKeyOpen(false);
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
  const kinds = Object.keys(ui.kinds) as (keyof typeof ui.kinds)[];

  return (
    <FigureFrame title={ui.title}>
      <div className="relative">
        <canvas
          ref={canvasRef}
          aria-label={ui.title}
          className="block aspect-[4/5] max-h-[80svh] w-full touch-pan-y bg-muted/40 sm:aspect-[4/3] lg:aspect-auto lg:h-[680px] lg:max-h-[85svh]"
        />
        <p className="pointer-events-none absolute top-12 left-2 flex flex-wrap lg:top-2 lg:max-w-[calc(100%-14rem)] gap-x-3 gap-y-1 bg-background/80 px-2 py-1 font-mono text-report-label">
          {kinds.map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1.5">
              <Mark node={{ kind, listed: true }} size={13} />
              {ui.kinds[kind]}
            </span>
          ))}
        </p>
        <div className="absolute top-2 right-2 flex gap-1">
          <button
            type="button"
            className={CONTROL}
            aria-label={ui.zoomIn}
            onClick={() => handle.current?.zoom(1.4)}
          >
            +
          </button>
          <button
            type="button"
            className={CONTROL}
            aria-label={ui.zoomOut}
            onClick={() => handle.current?.zoom(1 / 1.4)}
          >
            −
          </button>
          <button
            type="button"
            className={CONTROL}
            aria-label={ui.fit}
            onClick={() => handle.current?.fit()}
          >
            ⤢
          </button>
          <button
            type="button"
            className={CONTROL}
            ref={keyButton}
            aria-expanded={keyOpen}
            aria-controls={layerId}
            onClick={() => {
              setKeyOpen(!keyOpen);
            }}
          >
            {ui.key}
          </button>
        </div>
        <p className="pointer-events-none absolute bottom-2 left-2 bg-background/80 px-1 font-mono text-report-label text-muted-foreground">
          {fill(ui.shown, { shown, total: model.nodes.length })}
        </p>
        {keyOpen ? (
          <Layer
            id={layerId}
            title={ui.key}
            close={ui.close}
            onClose={() => {
              setKeyOpen(false);
              keyButton.current?.focus();
            }}
          >
            <Key ui={ui} onSelect={(at) => select(at, 'list')} />
          </Layer>
        ) : selected === undefined ? null : (
          <Layer
            id={layerId}
            title={model.nodes[selected]?.label ?? ''}
            close={ui.close}
            onClose={() => {
              select(undefined, 'map');
              keyButton.current?.focus();
            }}
          >
            <Panel at={selected} ui={ui} onSelect={(at) => select(at, 'list')} />
          </Layer>
        )}
        <div className="sr-only">
          <table>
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
        </div>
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

const CONTROL =
  'inline-flex h-8 min-w-8 items-center justify-center border border-input bg-background px-2 font-mono text-report-label outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

type MapUi = ReturnType<typeof useContent>['ownershipUi']['map'];

/** A layer over the map: at the right from 1024px, over the lower part under 1024px. It scrolls
 * inside itself, so that it never makes the page longer. */
function Layer({
  id,
  title,
  close,
  onClose,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly close: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  // The layer takes the focus when it opens, so that a keyboard user reads it next.
  const focus = useCallback((button: HTMLButtonElement | null) => {
    button?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      id={id}
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      className="absolute inset-x-2 bottom-2 flex max-h-[58%] flex-col border border-border bg-background lg:top-12 lg:right-2 lg:bottom-2 lg:left-auto lg:max-h-none lg:w-[22rem]"
    >
      <div className="flex items-start gap-2 border-b border-border px-3 py-2">
        <h4 className="min-w-0 flex-1 text-body-sm font-medium break-words">{title}</h4>
        <button ref={focus} type="button" className={CONTROL} aria-label={close} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{children}</div>
    </section>
  );
}

/** The entity of the layer: its kind, its list status, its circle, and its links. */
function Panel({
  at,
  ui,
  onSelect,
}: {
  readonly at: number;
  readonly ui: MapUi;
  readonly onSelect: (at: number) => void;
}) {
  const node = model.nodes[at];
  if (node === undefined) return null;
  const links = (model.linksOf[at] ?? [])
    .map((row) => model.links[row])
    .filter((link) => link !== undefined);
  const owners = links.filter((link) => link.type === 'owns' && link.to === at);
  const holdings = links.filter((link) => link.type === 'owns' && link.from === at);
  const other = links.filter((link) => link.type !== 'owns');
  const head = heads[node.circle];
  return (
    <div key={at} aria-live="polite">
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-body-sm text-muted-foreground">
        <span className="inline-flex items-center" style={{ color: tintOf(node) }}>
          <Mark node={node} />
        </span>
        {ui.kinds[node.kind]} · {node.listed ? ui.listed : ui.unlisted}
      </p>
      {head !== undefined && (
        <p className="text-body-sm text-muted-foreground">
          {fill(ui.circle, { name: model.nodes[head]?.label ?? '' })}
        </p>
      )}
      <Rows title={ui.owners} at={at} links={owners} ui={ui} onSelect={onSelect} />
      <Rows title={ui.holdings} at={at} links={holdings} ui={ui} onSelect={onSelect} />
      <Rows title={ui.other} at={at} links={other} ui={ui} onSelect={onSelect} named />
    </div>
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
          className="w-full text-left text-body-sm break-words underline decoration-dotted underline-offset-4 outline-none hover:text-signal focus-visible:ring-[3px] focus-visible:ring-ring/50"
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

/** The key: what a mark and a line mean, how to use the map, the circles as buttons that select
 * their first entity, and the note on the data. */
function Key({ ui, onSelect }: { readonly ui: MapUi; readonly onSelect: (at: number) => void }) {
  const [missed, setMissed] = useState(false);
  const list = useId();
  // The search is the keyboard path to each entity: the canvas takes no focus.
  const find = (text: string) => {
    const wanted = text.trim().toLowerCase();
    if (wanted === '') return;
    const exact = model.nodes.findIndex((node) => node.label.toLowerCase() === wanted);
    const at =
      exact >= 0
        ? exact
        : model.nodes.findIndex((node) => node.label.toLowerCase().includes(wanted));
    setMissed(at < 0);
    if (at >= 0) onSelect(at);
  };
  return (
    <div className="mt-2 flex flex-col gap-3 text-body-sm">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const q = new FormData(event.currentTarget).get('q');
          find(typeof q === 'string' ? q : '');
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="font-mono text-report-label text-muted-foreground">{ui.search}</span>
          <input
            name="q"
            list={list}
            autoComplete="off"
            className="h-8 w-full border border-input bg-background px-2 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
        <datalist id={list}>
          {LABELS.map((label) => (
            <option key={label} value={label} />
          ))}
        </datalist>
        {missed && <p className="mt-1 text-muted-foreground">{ui.noMatch}</p>}
      </form>
      <ul className="flex flex-col gap-1">
        <li className="flex items-center gap-2">
          <Mark node={{ kind: 'company', listed: true }} size={14} />
          {ui.solid}
        </li>
        <li className="flex items-center gap-2">
          <Mark node={{ kind: 'company', listed: false }} size={14} />
          {ui.pale}
        </li>
        <li>{ui.larger}</li>
        <li>{ui.owns}</li>
      </ul>
      <p className="text-muted-foreground">
        <span className="hidden pointer-fine:inline">{ui.hintMouse}</span>
        <span className="pointer-fine:hidden">{ui.hintTouch}</span>
      </p>
      <div>
        <h5 className="font-mono text-report-label text-muted-foreground">{ui.circles}</h5>
        <ul className="mt-1 flex flex-col">
          {heads.map((head, circle) => (
            <li key={head}>
              <button
                type="button"
                className="flex w-full items-center gap-2 py-1 text-left break-words outline-none hover:text-signal focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => {
                  onSelect(head);
                }}
              >
                <span className="size-2.5 shrink-0" style={{ background: TINTS[circle] }} />
                {model.nodes[head]?.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-muted-foreground">{fill(ui.note, { release: model.release })}</p>
    </div>
  );
}
