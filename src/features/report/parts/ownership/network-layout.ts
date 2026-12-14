/** A party of one network, with the name that the figure draws. */
export interface NetworkNode {
  readonly id: string;
  readonly label: string;
}

/** A link of one network, from the owner to the owned party, with the words that the figure draws. */
export interface NetworkLink {
  readonly from: string;
  readonly to: string;
  readonly label: string;
}

/** A box of text: its left side, the middle of its row, and its width. */
interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** The drawing of one group of parties that links join. */
export interface NetworkPiece<N extends NetworkNode, L extends NetworkLink> {
  readonly width: number;
  readonly height: number;
  /** The height of one row of text. */
  readonly row: number;
  /** The mark of each party, then its name. */
  readonly nodes: readonly { readonly node: N; readonly box: Box }[];
  /** The curve of each link, the point where it ends, and the words after that point. */
  readonly links: readonly {
    readonly link: L;
    readonly path: string;
    readonly end: { readonly x: number; readonly y: number };
    readonly text: Box;
  }[];
  /** One line for each owner: from its name to the column before the last party that it links to. */
  readonly stems: readonly { readonly x1: number; readonly x2: number; readonly y: number }[];
  /** One line for each party at which two links or more end: it joins the words of these links. */
  readonly brackets: readonly { readonly x: number; readonly y1: number; readonly y2: number }[];
}

// The sizes of the paper figure, in px. Geist Mono at 7.5px: each character is 0.6 em wide.
const CHAR = 4.5;
const ROW = 9;
// The mark of a party and the space after it.
const MARK = 9;
// The arrow at the end of a link and the space after it.
const ARROW = 7;
// The space between two columns, where the curves are.
const FAN = 18;
// The space between two parties of a column.
const GAP = 2;

/** The groups of parties that links join, in the order of the first party of each group. */
function groupsOf<N extends NetworkNode>(
  nodes: readonly N[],
  links: readonly NetworkLink[],
): N[][] {
  const group = new Map(nodes.map((node) => [node.id, node.id]));
  for (const link of links) {
    const [a, b] = [group.get(link.from), group.get(link.to)];
    for (const [id, one] of group) if (one === b && a !== undefined) group.set(id, a);
  }
  const names = [...new Set(group.values())];
  return names.map((name) => nodes.filter((node) => group.get(node.id) === name));
}

/** Place one group. In a column of `inline`, the words of a link are on the row of the owned
 * party, before its mark; in each other column, they are under the name of that party. The result
 * also gives the height of each column. */
function place<N extends NetworkNode, L extends NetworkLink>(
  nodes: readonly N[],
  links: readonly L[],
  inline: ReadonlySet<number>,
): { readonly piece: NetworkPiece<N, L>; readonly heights: readonly number[] } {
  const column = new Map(nodes.map((node) => [node.id, 0]));
  const at = (id: string): number => column.get(id) ?? 0;
  // The longest path from a party with no owner gives the first column of each party.
  for (let pass = 0; ; pass += 1) {
    const late = links.filter((link) => at(link.to) <= at(link.from));
    if (late.length === 0) break;
    if (pass > nodes.length) throw new Error('a network has a loop');
    for (const link of late) column.set(link.to, at(link.from) + 1);
  }
  // Then each owner goes to the column before its nearest owned party, the last columns first.
  for (const node of [...nodes].sort((a, b) => at(b.id) - at(a.id))) {
    const owned = links.filter((link) => link.from === node.id).map((link) => at(link.to));
    if (owned.length > 0) column.set(node.id, Math.min(...owned) - 1);
  }

  const into = (id: string) => links.filter((link) => link.to === id);
  const tops = new Map<string, { readonly x: number; readonly y: number }>();
  const names = new Map<string, Box>();
  const name = (id: string): Box => names.get(id) ?? { x: 0, y: 0, width: 0 };
  const rights: number[] = [];
  // The rows that a link crosses on its way to a column that is not the next one.
  const crossed: { readonly from: number; readonly to: number; readonly y: number }[] = [];
  const count = Math.max(0, ...nodes.map((node) => at(node.id))) + 1;
  let x = 0;
  const heights: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const under = !inline.has(index);
    // The parties of the column, in the order of the rows of their owners.
    const order = nodes
      .filter((node) => at(node.id) === index)
      .map((node, position) => {
        const rows = into(node.id).map((link) => name(link.from).y);
        return { node, position, mean: rows.reduce((sum, one) => sum + one, 0) / rows.length };
      })
      .sort((a, b) => a.mean - b.mean || a.position - b.position);
    let y = 0;
    let width = 0;
    for (const { node } of order) {
      const lines = into(node.id);
      const words = Math.max(0, ...lines.map((link) => link.label.length)) * CHAR;
      const rows = under ? 1 + lines.length : Math.max(1, lines.length);
      for (;;) {
        const top = y;
        const hit = crossed.find(
          (one) =>
            one.from < index && index < one.to && one.y < top + rows * ROW && one.y + ROW > top,
        );
        if (hit === undefined) break;
        y = hit.y + ROW + GAP;
      }
      // On the row of the party: the arrow, the words, a line that joins two links or more, the name.
      const lead = under || lines.length === 0 ? 0 : ARROW + words + (lines.length > 1 ? 9 : 4);
      const box = {
        x: x + lead,
        y: y + (under ? ROW : rows * ROW) / 2,
        width: MARK + node.label.length * CHAR,
      };
      tops.set(node.id, { x, y });
      names.set(node.id, box);
      width = Math.max(width, lead + box.width, under && lines.length > 0 ? ARROW + words : 0);
      y += rows * ROW + GAP;
    }
    heights.push(y - GAP);
    for (const link of links)
      if (at(link.from) === index && at(link.to) > index + 1)
        crossed.push({ from: index, to: at(link.to), y: name(link.from).y - ROW / 2 });
    rights.push(x + width);
    x += width + FAN;
  }

  // The links that end at one party, in the order of the rows of their owners.
  const rowOf = (link: L): number =>
    into(link.to)
      .sort((a, b) => name(a.from).y - name(b.from).y || at(a.from) - at(b.from))
      .indexOf(link);
  const edge = (link: NetworkLink): number => rights[at(link.to) - 1] ?? 0;
  const text = (value: number): string => String(Math.round(value * 10) / 10);
  const piece = {
    width: x - FAN,
    height: Math.max(...heights),
    row: ROW,
    nodes: nodes.map((node) => ({ node, box: name(node.id) })),
    links: links.map((link) => {
      const top = tops.get(link.to) ?? { x: 0, y: 0 };
      const y = top.y + (rowOf(link) + (inline.has(at(link.to)) ? 0.5 : 1.5)) * ROW;
      const from = name(link.from).y;
      const middle = (edge(link) + top.x) / 2;
      return {
        link,
        path: `M${text(edge(link))} ${text(from)}C${text(middle)} ${text(from)} ${text(middle)} ${text(y)} ${text(top.x)} ${text(y)}`,
        end: { x: top.x, y },
        text: { x: top.x + ARROW, y, width: link.label.length * CHAR },
      };
    }),
    stems: nodes.flatMap((node) => {
      const ends = links.filter((link) => link.from === node.id).map(edge);
      const box = name(node.id);
      return ends.length === 0
        ? []
        : [{ x1: box.x + box.width + 2, x2: Math.max(...ends), y: box.y }];
    }),
    brackets: nodes.flatMap((node) => {
      const rows = into(node.id).length;
      const top = tops.get(node.id) ?? { x: 0, y: 0 };
      return rows < 2 || !inline.has(at(node.id))
        ? []
        : [{ x: name(node.id).x - 5, y1: top.y + ROW / 2, y2: top.y + (rows - 0.5) * ROW }];
    }),
  };
  return { piece, heights };
}

/** Place the parties and the links of one network: one drawing for each group of parties that
 * links join. The owner is at the left of the owned party: a party is in the column before the
 * nearest party that it links to. The words of a link are at its end: under the name of the owned
 * party, or, where the width `limit` lets the tallest column be shorter, on the row of that party
 * before its mark. The result is the same for the same input: no random value and no measure of
 * the page. */
export function layoutNetwork<N extends NetworkNode, L extends NetworkLink>(
  nodes: readonly N[],
  links: readonly L[],
  limit: number,
): NetworkPiece<N, L>[] {
  return groupsOf(nodes, links).map((group) => {
    const ids = new Set(group.map((node) => node.id));
    const inside = links.filter((link) => ids.has(link.from));
    const inline = new Set<number>();
    let best = place(group, inside, inline);
    for (;;) {
      const { heights } = best;
      const tallest = heights
        .map((height, index) => ({ height, index }))
        .filter((one) => !inline.has(one.index))
        .sort((a, b) => b.height - a.height || a.index - b.index)[0];
      if (tallest === undefined) break;
      const next = place(group, inside, new Set([...inline, tallest.index]));
      if (next.piece.width > limit) break;
      inline.add(tallest.index);
      best = next;
    }
    return best.piece;
  });
}
