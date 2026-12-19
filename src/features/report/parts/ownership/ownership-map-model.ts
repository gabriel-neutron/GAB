// The model of the ownership map: the rows of its data file, the marks, and which entities are
// shown. The three exports are one job: the canvas, the panel and the key read the same model.

export type MapKind = 'company' | 'bank' | 'person' | 'state_body';
export type MapCheck = 'person' | 'rule' | 'ai' | 'dataset';
export interface MapNode {
  readonly label: string;
  readonly kind: MapKind;
  readonly listed: boolean;
  readonly x: number;
  readonly y: number;
  /** The coloured circle of closely linked entities, or -1. */
  readonly circle: number;
  readonly score: number;
  readonly start: boolean;
}
export interface MapLink {
  readonly from: number;
  readonly to: number;
  readonly type: string;
  readonly share: string;
  readonly check: MapCheck;
}
export interface MapModel {
  readonly release: string;
  readonly nodes: readonly MapNode[];
  readonly links: readonly MapLink[];
  /** For each entity, the row numbers of its links. */
  readonly linksOf: readonly (readonly number[])[];
}

/** The icons of figure 12 (company, bank), and a person and a state body in the same style, each
 * in a box of 14 by 14 round the origin. */
export const GLYPH: Readonly<Record<MapKind, string>> = {
  company: 'M4.8,0A4.8,4.8 0 1 1 -4.8,0A4.8,4.8 0 1 1 4.8,0Z',
  bank: 'M0,-6.8L7,-3.2L-7,-3.2ZM-7,4.6L7,4.6L7,6.6L-7,6.6ZM-6,-2.2L-3.8,-2.2L-3.8,3.8L-6,3.8ZM-1.1,-2.2L1.1,-2.2L1.1,3.8L-1.1,3.8ZM3.8,-2.2L6,-2.2L6,3.8L3.8,3.8Z',
  person:
    'M2.7,-3.6A2.7,2.7 0 1 1 -2.7,-3.6A2.7,2.7 0 1 1 2.7,-3.6ZM-5.4,6.6C-5.4,0.6 5.4,0.6 5.4,6.6Z',
  state_body:
    'M0,-6.8L1.7,-2.35L6.47,-2.1L2.76,.9L4,5.5L0,2.9L-4,5.5L-2.76,.9L-6.47,-2.1L-1.7,-2.35Z',
};

const KINDS = new Set<string>(Object.keys(GLYPH));
const CHECKS = new Set<string>(['person', 'rule', 'ai', 'dataset']);

/** The model of the data file, or an error when a row has the wrong shape. */
export const modelOf = (file: unknown): MapModel => {
  const data = file as Record<string, unknown>;
  const rows = (key: string) => {
    const value = data[key];
    if (!Array.isArray(value)) throw new Error(`The ownership map has no ${key}.`);
    return value as unknown[][];
  };
  const nodes = rows('nodes').map((row): MapNode => {
    const [label, kind, listed, x, y, circle, score, start] = row;
    if (typeof label !== 'string' || typeof kind !== 'string' || !KINDS.has(kind))
      throw new Error('A node of the ownership map has the wrong shape.');
    return {
      label,
      kind: kind as MapKind,
      listed: listed === 1,
      x: Number(x),
      y: Number(y),
      circle: Number(circle),
      score: Number(score),
      start: start === 1,
    };
  });
  const links = rows('links').map((row): MapLink => {
    const [from, to, type, share, check] = row;
    if (
      typeof from !== 'number' ||
      typeof to !== 'number' ||
      nodes[from] === undefined ||
      nodes[to] === undefined ||
      typeof check !== 'string' ||
      !CHECKS.has(check)
    )
      throw new Error('A link of the ownership map has the wrong shape.');
    return { from, to, type: String(type), share: String(share), check: check as MapCheck };
  });
  const linksOf = nodes.map((): number[] => []);
  links.forEach((link, at) => {
    linksOf[link.from]?.push(at);
    linksOf[link.to]?.push(at);
  });
  return { release: String(data['release']), nodes, links, linksOf };
};

/** The most names on the map at one time: more names make the map hard to read. */
const NAMES = 4;
/** A very large entity opens its most important neighbours only; the panel lists all of them. */
const OPEN_MOST = 60;

/** Which entities are shown. The first view shows the start entities; a click opens or closes the
 * links of an entity. Row 0 is the hub of the network. */
export class MapView {
  readonly shown = new Set<number>();
  readonly opened = new Set<number>();
  private readonly start = new Set<number>();
  /** The last search result, and the path that joins it to the first view. */
  private revealed: readonly number[] = [];
  private readonly model: MapModel;

  constructor(model: MapModel) {
    this.model = model;
    model.nodes.forEach((node, at) => {
      if (node.start) this.start.add(at);
    });
    this.update();
  }

  /** The other end of each link of an entity, most important first. */
  neighbours(at: number): number[] {
    const { links, linksOf, nodes } = this.model;
    const ends = new Set(
      (linksOf[at] ?? []).map((row) => {
        const link = links[row];
        return link?.from === at ? link.to : (link?.from ?? at);
      }),
    );
    return [...ends].sort((a, b) => (nodes[b]?.score ?? 0) - (nodes[a]?.score ?? 0) || a - b);
  }

  /** The number of neighbours of an entity that are not shown. */
  hidden(at: number): number {
    return this.neighbours(at).filter((next) => !this.shown.has(next)).length;
  }

  /** Opens the links of an entity, or closes them when they are open. */
  toggle(at: number): void {
    if (this.opened.has(at)) this.opened.delete(at);
    else if (this.hidden(at) > 0) this.opened.add(at);
    this.update();
  }

  /** Shows a search result and the shortest path of links that joins it to the first view, so
   * that no entity stands alone. */
  reveal(at: number): void {
    const from = new Map<number, number | undefined>([[at, undefined]]);
    let end: number | undefined = this.start.has(at) ? at : undefined;
    for (const queue = [at]; queue.length > 0 && end === undefined;) {
      const next = queue.shift() ?? at;
      for (const one of this.neighbours(next))
        if (!from.has(one)) {
          from.set(one, next);
          if (this.start.has(one)) {
            end = one;
            break;
          }
          queue.push(one);
        }
    }
    const path: number[] = [];
    for (let one = end; one !== undefined; one = from.get(one)) path.push(one);
    this.revealed = path;
    this.update();
  }

  /** Shows the first view, the search path, and the links of each open entity that is shown. An
   * open entity that is no longer shown closes, so that a close always gives back the view before. */
  private update(): void {
    this.shown.clear();
    for (const at of [...this.start, ...this.revealed]) this.shown.add(at);
    for (const queue = [...this.shown].filter((at) => this.opened.has(at)); queue.length > 0;) {
      const at = queue.shift() ?? 0;
      for (const next of this.neighbours(at).slice(0, OPEN_MOST)) {
        if (this.shown.has(next)) continue;
        this.shown.add(next);
        if (this.opened.has(next)) queue.push(next);
      }
    }
    for (const at of this.opened) if (!this.shown.has(at)) this.opened.delete(at);
  }

  /** The entities that get a name: the most important, or the selection and its most important
   * shown neighbours. */
  names(selected: number | undefined): number[] {
    if (selected !== undefined)
      return [
        selected,
        ...this.neighbours(selected)
          .filter((next) => this.shown.has(next))
          .slice(0, NAMES - 1),
      ];
    const { nodes } = this.model;
    return [...this.shown]
      .sort((a, b) => (nodes[b]?.score ?? 0) - (nodes[a]?.score ?? 0) || a - b)
      .slice(0, NAMES);
  }

  /** The scale of the mark of an entity: three sizes by score, and the hub the largest. */
  size(at: number): number {
    if (at === 0) return 4.6;
    const score = this.model.nodes[at]?.score ?? 0;
    return score >= 40 ? 2 : score >= 10 ? 1.25 : 0.8;
  }
}
