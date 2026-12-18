import { describe, expect, it } from 'vitest';

import { packGroups } from './pack-groups';

const at = (places: Float64Array, node: number) => ({
  x: places[2 * node] ?? 0,
  y: places[2 * node + 1] ?? 0,
});

describe('packGroups', () => {
  it('moves two groups that lie on the same middle apart, at the same scale', () => {
    // Group A: nodes 0-1. Group B: nodes 2-3. All four sit on top of each other.
    const places = Float64Array.from([-1, 0, 1, 0, 0, -1, 0, 1]);
    packGroups(places, Uint32Array.from([0, 1, 2, 3]), 4);
    const [a0, a1, b0, b1] = [0, 1, 2, 3].map((node) => at(places, node));
    if (!a0 || !a1 || !b0 || !b1) throw new Error('missing node');
    const width = Math.hypot(a1.x - a0.x, a1.y - a0.y);
    expect(Math.hypot(b1.x - b0.x, b1.y - b0.y)).toBeCloseTo(width);
    const gap = Math.hypot((a0.x + a1.x - b0.x - b1.x) / 2, (a0.y + a1.y - b0.y - b1.y) / 2);
    expect(gap).toBeGreaterThan(width);
  });

  it('keeps the direction of one group', () => {
    const places = Float64Array.from([5, 5, 6, 6]);
    packGroups(places, Uint32Array.from([0, 1]), 2);
    const dx = (places[2] ?? 0) - (places[0] ?? 0);
    expect(dx).toBeGreaterThan(0);
    expect((places[3] ?? 0) - (places[1] ?? 0)).toBeCloseTo(dx);
  });

  it('pulls a far node of a group back near the rest', () => {
    // A star of 60 nodes near the middle, and one node far out on the same group.
    const count = 62;
    const places = new Float64Array(2 * count);
    const ends: number[] = [];
    for (let node = 1; node < count; node += 1) {
      places[2 * node] = Math.cos(node);
      places[2 * node + 1] = Math.sin(node);
      ends.push(0, node);
    }
    places[2 * (count - 1)] = 1000;
    packGroups(places, Uint32Array.from(ends), count);
    const reach = (node: number) =>
      Math.hypot(
        (places[2 * node] ?? 0) - (places[0] ?? 0),
        (places[2 * node + 1] ?? 0) - (places[1] ?? 0),
      );
    expect(reach(count - 1)).toBeLessThan(reach(1) * 1.3);
  });
});
