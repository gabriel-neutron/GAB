import { describe, expect, it } from 'vitest';
import { layoutNetwork, type NetworkPiece } from './network-layout';
import { ownershipNetworks } from './ownership-network';

const node = (id: string) => ({ id, label: id });
const link = (from: string, to: string, label = 'x') => ({ from, to, label });

/** The boxes of text of one drawing: the names, then the words of the links. */
const boxesOf = (piece: NetworkPiece<{ id: string; label: string }, ReturnType<typeof link>>) => [
  ...piece.nodes.map((one) => one.box),
  ...piece.links.map((one) => one.text),
];

describe('the layout of a network', () => {
  it('puts the owner at the left of the owned party, in the column before the nearest one', () => {
    const [piece, ...rest] = layoutNetwork(
      ['a', 'b', 'c', 'd'].map(node),
      [link('a', 'b'), link('b', 'c'), link('a', 'c'), link('d', 'c')],
      640,
    );
    expect(rest).toEqual([]);
    const x = new Map(piece?.nodes.map((one) => [one.node.id, one.box.x]));
    expect(x.get('a')).toBeLessThan(x.get('b') ?? 0);
    expect(x.get('b')).toBeLessThan(x.get('c') ?? 0);
    // An owner with no owner is in the column before its owned party, not in the first column.
    expect(x.get('d')).toBeGreaterThan(x.get('a') ?? 0);
    expect(x.get('d')).toBeLessThan(x.get('c') ?? 0);
  });

  it('gives one drawing for each group of parties that links join, and the same result each time', () => {
    const input = [['a', 'b', 'c', 'd'].map(node), [link('a', 'b'), link('c', 'd')], 640] as const;
    expect(layoutNetwork(...input)).toHaveLength(2);
    expect(layoutNetwork(...input)).toEqual(layoutNetwork(...input));
  });

  it('refuses a loop', () => {
    expect(() =>
      layoutNetwork(['a', 'b'].map(node), [link('a', 'b'), link('b', 'a')], 640),
    ).toThrow(/loop/);
  });

  it('puts the words under the names when the width is small, and beside them when it is not', () => {
    const input = [['a', 'b'].map(node), [link('a', 'b', 'a long label of a link')]] as const;
    const [narrow] = layoutNetwork(...input, 100);
    const [wide] = layoutNetwork(...input, 640);
    expect(narrow?.height).toBeGreaterThan(wide?.height ?? 0);
    expect(narrow?.width).toBeLessThan(wide?.width ?? 0);
    expect(wide?.width).toBeLessThanOrEqual(640);
  });

  it('draws each network of figure 13 in the width of the paper, with no text on another text', () => {
    expect(ownershipNetworks).toHaveLength(9);
    for (const piece of ownershipNetworks.flatMap((one) => one.pieces)) {
      expect(piece.width).toBeLessThanOrEqual(640);
      const boxes = boxesOf(piece);
      for (const [index, a] of boxes.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.width).toBeLessThanOrEqual(piece.width);
        expect(a.y + piece.row / 2).toBeLessThanOrEqual(piece.height);
        for (const b of boxes.slice(index + 1))
          expect(
            Math.abs(a.y - b.y) >= piece.row || a.x + a.width <= b.x || b.x + b.width <= a.x,
          ).toBe(true);
      }
      // A link ends at the right of the name of its owner.
      const names = new Map(piece.nodes.map((one) => [one.node.id, one.box]));
      for (const { link: one, end } of piece.links) {
        const owner = names.get(one.from);
        expect(end.x).toBeGreaterThan((owner?.x ?? 0) + (owner?.width ?? 0));
      }
    }
  });
});
