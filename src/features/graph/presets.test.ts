import { describe, expect, it } from 'vitest';

import { KEY_HUBS, groupsOf, keptOf } from './presets';

const link = (source: string, target: string, relationType = 'owns') => ({
  source,
  target,
  relationType,
});

describe('the key network', () => {
  it('keeps the hubs and each entity that links two hubs, and no leaf', () => {
    // `KEY_HUBS` hubs of three leaves each, and `bridge` linked to two of them.
    const hubs = Array.from({ length: KEY_HUBS }, (_, index) => `hub${String(index)}`);
    const links = [
      ...hubs.flatMap((hub) => [link(hub, `${hub}a`), link(hub, `${hub}b`), link(hub, `${hub}c`)]),
      link('hub0', 'bridge'),
      link('hub1', 'bridge'),
    ];
    const kept = keptOf('key', links, null, 1);
    expect(kept?.has('hub0')).toBe(true);
    expect(kept?.has('bridge')).toBe(true);
    expect(kept?.has('hub0a')).toBe(false);
  });

  it('ranks no hub by a flag or a designation link', () => {
    const many = (hub: string, type: string) =>
      Array.from({ length: 5 }, (_, index) => link(hub, `${hub}${String(index)}`, type));
    const links = [...many('registry', 'flags'), ...many('act', 'designated_by'), link('a', 'b')];
    expect(keptOf('key', links, null, 1)).toEqual(new Set(['a', 'b']));
  });
});

describe('the neighbourhood', () => {
  const links = [
    link('ship', 'owner'),
    link('ship', 'act', 'designated_by'),
    link('act', 'other', 'designated_by'),
    link('owner', 'parent'),
    link('parent', 'far'),
  ];

  it('keeps the entity and each relation it has, of every family', () => {
    expect(keptOf('neighbourhood', links, 'ship', 1)).toEqual(new Set(['ship', 'owner', 'act']));
  });

  it('takes the second step through the operational links only', () => {
    // `other` is two steps away through a legal act, so it stays out.
    expect(keptOf('neighbourhood', links, 'ship', 2)).toEqual(
      new Set(['ship', 'owner', 'act', 'parent']),
    );
  });

  it('keeps nothing with no entity', () => {
    expect(keptOf('neighbourhood', links, null, 1)?.size).toBe(0);
  });
});

describe('a chain view', () => {
  it('keeps the entities that a relation of its types touches', () => {
    const links = [link('field', 'port', 'crude_flows_to'), link('port', 'owner')];
    expect(keptOf('flows', links, null, 1)).toEqual(new Set(['field', 'port']));
    expect(keptOf('military', links, null, 1)?.size).toBe(0);
  });

  it('keeps all with no view', () => {
    expect(keptOf('all', [link('a', 'b')], null, 1)).toBeNull();
  });
});

describe('the groups of a view', () => {
  it('counts the separate groups that the kept entities make', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('d', 'e'), link('c', 'out')];
    expect(groupsOf(new Set(['a', 'b', 'c', 'd', 'e', 'f']), links)).toBe(3);
  });
});
