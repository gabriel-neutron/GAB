// The forces pull every connected group to the same middle, so a view of many small groups reads
// as one disc. This moves each group, whole, to its own place in rows, the largest first. The
// shape inside a group does not change, only its scale. A node that the forces throw far from its
// group is pulled back to a thin band, so one far node cannot shrink the rest.

// Origin: the "All" view has one group of about nine nodes in ten, and the key network one of
// more than eight in ten; the oil and gas view has no group of more than half its nodes.
const DOMINANT = 0.8;

const median = (values: number[]): number => {
  values.sort((one, two) => one - two);
  return values[Math.floor(values.length / 2)] ?? 0;
};

/** Moves each connected group of `places` (x then y of each node) apart, in place, around the
 * point 0. `ends` holds the two node indexes of each link. */
export function packGroups(places: Float64Array, ends: Uint32Array, count: number): void {
  // A place that is not a number would spread to every group, so the answer stays as it is.
  if (!places.every(Number.isFinite)) return;
  const parent = Int32Array.from({ length: count }, (_, index) => index);
  const root = (node: number): number => {
    let at = node;
    while (parent[at] !== at) {
      const up = parent[at] ?? at;
      parent[at] = parent[up] ?? up;
      at = up;
    }
    return at;
  };
  for (let link = 0; link < ends.length; link += 2) {
    const one = root(ends[link] ?? 0);
    const two = root(ends[link + 1] ?? 0);
    if (one !== two) parent[one] = two;
  }
  const groups = new Map<number, number[]>();
  for (let node = 0; node < count; node += 1) {
    const key = root(node);
    const held = groups.get(key);
    if (held === undefined) groups.set(key, [node]);
    else held.push(node);
  }
  const largest = [...groups.values()].reduce((most, nodes) => Math.max(most, nodes.length), 0);
  // One group that holds most nodes reads best alone in the middle, with the small groups around
  // it, as the forces leave them. Rows would draw the large group small in its own row.
  const parts =
    largest >= DOMINANT * count
      ? [Array.from({ length: count }, (_, node) => node)]
      : [...groups.values()];
  const shapes = parts.map((nodes) => {
    // The median and not the mean: a far node must not move the middle of its group.
    const x = median(nodes.map((node) => places[2 * node] ?? 0));
    const y = median(nodes.map((node) => places[2 * node + 1] ?? 0));
    const far = (node: number): number =>
      Math.hypot((places[2 * node] ?? 0) - x, (places[2 * node + 1] ?? 0) - y);
    const distances = nodes.map(far).sort((one, two) => one - two);
    // The radius of 98% of the nodes, and a band of a tenth of it for the rest.
    const inner = distances[Math.floor(distances.length * 0.98)] ?? 0;
    if (inner > 0) {
      for (const node of nodes) {
        const out = far(node);
        if (out <= inner) continue;
        const pulled = inner * (1 + 0.1 * (1 - Math.exp(-(out - inner) / inner)));
        places[2 * node] = x + (((places[2 * node] ?? 0) - x) * pulled) / out;
        places[2 * node + 1] = y + (((places[2 * node + 1] ?? 0) - y) * pulled) / out;
      }
    }
    const radius = inner * 1.1;
    return { nodes, x, y, radius };
  });
  shapes.sort((one, two) => two.nodes.length - one.nodes.length || two.radius - one.radius);
  // Strong gravity crushes a large group more than a small one, and a large group holds the hubs,
  // which draw large. So a group gets more room than its node count: the root of the count, times
  // a term that grows with the count. Origin: tuned on a screen on the oil and gas view.
  const scaleOf = (shape: { nodes: readonly number[]; radius: number }): number => {
    const size = shape.nodes.length;
    return shape.radius > 0 ? (Math.sqrt(size) * (1 + Math.log10(size))) / shape.radius : 1;
  };
  const cellOf = (shape: { nodes: readonly number[]; radius: number }): number =>
    2 * Math.max(shape.radius * scaleOf(shape), 1) + 1;
  // Rows near as wide as they are high, so the picture fills a square frame.
  const rowWidth = Math.sqrt(shapes.reduce((sum, shape) => sum + cellOf(shape) ** 2, 0));

  const centres: { x: number; y: number }[] = [];
  let cursorX = 0;
  let rowTop = 0;
  let rowHeight = 0;
  for (const shape of shapes) {
    const cell = cellOf(shape);
    if (cursorX > 0 && cursorX + cell > rowWidth) {
      cursorX = 0;
      rowTop += rowHeight;
      rowHeight = 0;
    }
    centres.push({ x: cursorX + cell / 2, y: rowTop + cell / 2 });
    cursorX += cell;
    rowHeight = Math.max(rowHeight, cell);
  }
  const span = (pick: (c: { x: number; y: number }) => number): number => {
    let low = Infinity;
    let high = -Infinity;
    for (const c of centres) {
      low = Math.min(low, pick(c));
      high = Math.max(high, pick(c));
    }
    return (low + high) / 2;
  };
  const midX = span((c) => c.x);
  const midY = span((c) => c.y);
  shapes.forEach((shape, index) => {
    const centre = centres[index] ?? { x: 0, y: 0 };
    const scale = scaleOf(shape);
    for (const node of shape.nodes) {
      places[2 * node] = ((places[2 * node] ?? 0) - shape.x) * scale + centre.x - midX;
      places[2 * node + 1] = ((places[2 * node + 1] ?? 0) - shape.y) * scale + centre.y - midY;
    }
  });
}
