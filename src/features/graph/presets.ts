// The views of the graph. Each view answers one question, so it draws only the entities that the
// question needs. `all` draws every entity and every relation, and the reader must ask for it.

import { familyOf } from './relation-families';

export type PresetId = 'key' | 'neighbourhood' | 'flows' | 'military' | 'all';

export const DEFAULT_PRESET: PresetId = 'key';

// The key network keeps this many hubs. Origin: the expert panel, measured on release 2026-11-30:
// 40 hubs and their bridges are 78 entities, and 85% of them are in one connected group.
export const KEY_HUBS = 40;

export const PRESETS: readonly { id: PresetId; label: string; reading: string }[] = [
  {
    id: 'key',
    label: 'Key network',
    reading: `The ${String(KEY_HUBS)} entities with the most operational links, and each entity that links two of them. Flag and designation links do not count`,
  },
  {
    id: 'neighbourhood',
    label: 'Neighbourhood',
    reading: 'One entity and each relation it has. Select an entity to open it',
  },
  {
    id: 'flows',
    label: 'Oil and gas',
    reading:
      'The flows of crude oil, products and gas, the ports where they load and discharge, and the ship-to-ship transfers',
  },
  {
    id: 'military',
    label: 'Military supply',
    reading: 'The companies that supply items to the arms industry, and the companies they supply',
  },
  { id: 'all', label: 'All', reading: 'Every entity and every relation. It is slow to read' },
];

export const isPresetId = (value: unknown): value is PresetId =>
  PRESETS.some(({ id }) => id === value);

/** How many steps the neighbourhood takes from its entity. */
export type Hops = 1 | 2;

const FLOW_TYPES: ReadonlySet<string> = new Set([
  'crude_flows_to',
  'supplies_crude_to',
  'sells_products_to',
  'products_flow_to',
  'gas_flows_to',
  'loads_at',
  'discharges_at',
  'sts_with',
]);

const MILITARY_TYPES: ReadonlySet<string> = new Set(['supplies_items_to']);

interface Link {
  readonly source: string;
  readonly target: string;
  readonly relationType: string;
}

// A legal act lists hundreds of entities and a flag registry flags hundreds of vessels. Both are
// administrative stars, so they rank no hub and carry no second step.
const isOperational = ({ source, target, relationType }: Link): boolean =>
  source !== target && relationType !== 'flags' && familyOf(relationType) !== 'designation';

function keyNetwork(links: readonly Link[]): ReadonlySet<string> {
  const neighbours = new Map<string, Set<string>>();
  const touch = (one: string, two: string): void => {
    const held = neighbours.get(one) ?? new Set<string>();
    held.add(two);
    neighbours.set(one, held);
  };
  for (const link of links) {
    if (!isOperational(link)) continue;
    touch(link.source, link.target);
    touch(link.target, link.source);
  }
  const hubs = new Set(
    [...neighbours]
      .sort(([one, a], [two, b]) => b.size - a.size || one.localeCompare(two))
      .slice(0, KEY_HUBS)
      .map(([node]) => node),
  );
  const kept = new Set(hubs);
  // A bridge links two hubs, so the hubs read as one network and not as separate stars.
  for (const [node, near] of neighbours) {
    if (hubs.has(node)) continue;
    let hubsNear = 0;
    for (const other of near) if (hubs.has(other)) hubsNear += 1;
    if (hubsNear >= 2) kept.add(node);
  }
  return kept;
}

function neighbourhood(links: readonly Link[], anchor: string, hops: Hops): ReadonlySet<string> {
  const kept = new Set([anchor]);
  for (const { source, target } of links) {
    if (source === anchor) kept.add(target);
    if (target === anchor) kept.add(source);
  }
  if (hops === 1) return kept;
  const first = new Set(kept);
  for (const link of links) {
    if (!isOperational(link)) continue;
    if (first.has(link.source)) kept.add(link.target);
    if (first.has(link.target)) kept.add(link.source);
  }
  return kept;
}

const touchedBy = (links: readonly Link[], types: ReadonlySet<string>): ReadonlySet<string> => {
  const kept = new Set<string>();
  for (const { source, target, relationType } of links) {
    if (!types.has(relationType)) continue;
    kept.add(source);
    kept.add(target);
  }
  return kept;
};

/**
 * The entities that a view keeps, or `null` when it keeps all of them. The neighbourhood with no
 * entity keeps none.
 */
export function keptOf(
  preset: PresetId,
  links: readonly Link[],
  anchor: string | null,
  hops: Hops,
): ReadonlySet<string> | null {
  switch (preset) {
    case 'key':
      return keyNetwork(links);
    case 'neighbourhood':
      return anchor === null ? new Set() : neighbourhood(links, anchor, hops);
    case 'flows':
      return touchedBy(links, FLOW_TYPES);
    case 'military':
      return touchedBy(links, MILITARY_TYPES);
    case 'all':
      return null;
  }
}

/** How many separate groups the kept entities make, through the links between them. */
export function groupsOf(kept: ReadonlySet<string>, links: readonly Link[]): number {
  const parent = new Map<string, string>();
  for (const node of kept) parent.set(node, node);
  const root = (node: string): string => {
    let at = node;
    for (let up = parent.get(at); up !== undefined && up !== at; up = parent.get(at)) at = up;
    return at;
  };
  let groups = kept.size;
  for (const { source, target } of links) {
    if (!kept.has(source) || !kept.has(target)) continue;
    const one = root(source);
    const two = root(target);
    if (one === two) continue;
    parent.set(one, two);
    groups -= 1;
  }
  return groups;
}
