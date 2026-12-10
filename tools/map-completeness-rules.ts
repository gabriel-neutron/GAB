// The completeness of each civil map point (#1534, ADR 0040). Pure rules, with no database.

export interface Entity {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  /** The GeoJSON type of the own geometry, or null. A position that a parent gives is not one. */
  readonly geometry: string | null;
  readonly assetKind: string | null;
  readonly positionPrecision: string | null;
  /** The operator or owner that a source writes as text. It is a lead and no link. */
  readonly operatorText: string | null;
  readonly attributeKeys: readonly string[];
}

export interface Relation {
  readonly type: string;
  readonly src: string;
  readonly dst: string;
  readonly validTo: string | null;
}

export interface SearchRecord {
  readonly entityId: string;
  readonly item: Item;
  /** The day of the search, YYYY-MM-DD. */
  readonly day: string;
  /** The documents that were read. */
  readonly documents: readonly string[];
}

export type Item = 'operator' | 'parent' | 'downstream';

// `waits`: item 2 has no party to start from. `kind_unknown`: a facility with no asset kind can be
// a field, so it is not shown as complete. `na`: the item does not apply.
export type State = 'held' | 'nothing_found' | 'open' | 'waits' | 'kind_unknown' | 'na';

export interface Point {
  readonly entity: Entity;
  readonly inMain: boolean;
  readonly operator: State;
  readonly parent: State;
  readonly downstream: State;
  readonly complete: boolean;
  readonly operators: readonly string[];
  readonly parents: readonly string[];
  readonly fields: { readonly point: number; readonly companies: number; readonly parents: number };
}

export interface Work {
  readonly item: Item | 'asset_kind';
  /** The entity to search: the point, or the party whose parent is absent. */
  readonly entity: string;
  /** The points that this search can complete. */
  readonly points: readonly string[];
}

const MILITARY = 'military_unit';
const PARTIES: ReadonlySet<string> = new Set(['company', 'bank', 'person', 'state_body']);
const FLOWS: ReadonlySet<string> = new Set(['crude_flows_to', 'gas_flows_to', 'products_flow_to']);
const FLOWING: ReadonlySet<string> = new Set(['field', 'pipeline_segment']);
// Operator decision, 10 December 2026: no stored table states the installation that a field
// feeds, so only a pipeline segment needs its downstream link to be complete. A field still
// shows a link that the record holds.
const NEEDS_DOWNSTREAM: ReadonlySet<string> = new Set(['pipeline_segment']);
const ENDS: ReadonlySet<string> = new Set(['facility', 'port']);
// A shared asset or a shared sanction is no chain of parent companies, so the network of item 2
// holds neither.
const NOT_IN_PARTY_NETWORK: ReadonlySet<string> = new Set(['facility', 'port', 'legal_act']);
const SANCTIONS: ReadonlySet<string> = new Set(['designated_by', 'restricted_by']);
// A position and the mark of an import are no information about the node.
const NOT_A_FIELD: ReadonlySet<string> = new Set([
  'position_precision',
  'v1_id',
  'latitude',
  'longitude',
]);

/** The connected groups of the entities, the largest first. */
const groupsOf = (
  ids: ReadonlySet<string>,
  relations: readonly Relation[],
): readonly (readonly string[])[] => {
  const up = new Map<string, string>([...ids].map((id) => [id, id]));
  const root = (id: string): string => {
    let at = id;
    for (let next = up.get(at); next !== undefined && next !== at; next = up.get(at)) {
      up.set(at, up.get(next) ?? next);
      at = next;
    }
    return at;
  };
  for (const { src, dst } of relations)
    if (ids.has(src) && ids.has(dst)) up.set(root(src), root(dst));
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const key = root(id);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [id]);
    else group.push(id);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
};

const push = (map: Map<string, string[]>, key: string, value: string): void => {
  const held = map.get(key);
  if (held === undefined) map.set(key, [value]);
  else if (!held.includes(value)) held.push(value);
};

export const completeness = (input: {
  readonly entities: readonly Entity[];
  readonly relations: readonly Relation[];
  readonly records: readonly SearchRecord[];
  /** Each merged id, and the entity that holds it today. */
  readonly aliases: ReadonlyMap<string, string>;
  /** The day of the report: a relation that ended before it is not current. */
  readonly today: string;
}) => {
  const civil = new Map(input.entities.filter((e) => e.type !== MILITARY).map((e) => [e.id, e]));
  const relations = input.relations.filter((r) => civil.has(r.src) && civil.has(r.dst));
  const current = relations.filter((r) => r.validTo === null || r.validTo >= input.today);

  const groups = groupsOf(new Set(civil.keys()), relations);
  const main = new Set(groups[0] ?? []);
  const partyNetwork = new Set(
    groupsOf(
      new Set(
        [...civil.values()].filter((e) => !NOT_IN_PARTY_NETWORK.has(e.type)).map((e) => e.id),
      ),
      relations.filter((r) => !SANCTIONS.has(r.type)),
    )[0] ?? [],
  );

  const operators = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();
  const flowing = new Set<string>();
  for (const { type, src, dst } of current) {
    const from = civil.get(src)?.type ?? '';
    const to = civil.get(dst)?.type ?? '';
    if (type === 'owns' || type === 'operates') push(operators, dst, src);
    // `subordinate_to` is command by its definition, but the record also uses it for a subsidiary.
    if (type === 'owns' && PARTIES.has(from) && PARTIES.has(to) && src !== dst)
      push(parentsOf, dst, src);
    if (type === 'subordinate_to' && PARTIES.has(from) && PARTIES.has(to) && src !== dst)
      push(parentsOf, src, dst);
    if (FLOWS.has(type) && ENDS.has(to) && src !== dst) flowing.add(src);
  }

  const recorded = new Set(
    input.records.map((r) => `${r.item} ${input.aliases.get(r.entityId) ?? r.entityId}`),
  );
  const searched = (item: Item, id: string): boolean => recorded.has(`${item} ${id}`);

  /** The parties and each of their ancestors. The set stops a ring. */
  const chainOf = (start: readonly string[]): ReadonlySet<string> => {
    const chain = new Set(start);
    for (const id of chain) for (const parent of parentsOf.get(id) ?? []) chain.add(parent);
    return chain;
  };

  const work = new Map<string, { item: Work['item']; entity: string; points: string[] }>();
  const todo = (item: Work['item'], entity: string, point: string): void => {
    const key = `${item} ${entity}`;
    const held = work.get(key);
    if (held === undefined) work.set(key, { item, entity, points: [point] });
    else held.points.push(point);
  };

  const fieldsOf = (id: string): number =>
    civil.get(id)?.attributeKeys.filter((key) => !NOT_A_FIELD.has(key)).length ?? 0;
  const sum = (ids: Iterable<string>): number =>
    [...ids].reduce((total, id) => total + fieldsOf(id), 0);

  const points: Point[] = [...civil.values()]
    .filter((e) => e.geometry !== null)
    .map((entity) => {
      const { id } = entity;
      const isParty = PARTIES.has(entity.type);
      // Only a party is an operator or an owner, so each end of a chain can take a record.
      const direct = (operators.get(id) ?? []).filter(
        (one) => one !== id && PARTIES.has(civil.get(one)?.type ?? ''),
      );

      let operator: State = 'na';
      if (!isParty) {
        if (direct.length > 0) operator = 'held';
        else if (searched('operator', id)) operator = 'nothing_found';
        else {
          operator = 'open';
          todo('operator', id, id);
        }
      }

      // A party on the map is the start of its own chain.
      const start = isParty ? [id] : direct;
      const chain = chainOf(start);
      let parent: State;
      if (start.length === 0) parent = operator === 'nothing_found' ? 'na' : 'waits';
      else if ([...chain].some((one) => partyNetwork.has(one))) parent = 'held';
      else {
        const tops = [...chain].filter((one) => !parentsOf.has(one));
        // A ring has no top, so each of its parties needs a record.
        const ends = tops.length > 0 ? tops : [...chain];
        const missing = ends.filter((one) => !searched('parent', one));
        parent = missing.length === 0 ? 'nothing_found' : 'open';
        for (const one of missing) todo('parent', one, id);
      }

      let downstream: State = 'na';
      if (entity.assetKind !== null && FLOWING.has(entity.assetKind)) {
        if (flowing.has(id)) downstream = 'held';
        else if (searched('downstream', id)) downstream = 'nothing_found';
        else if (NEEDS_DOWNSTREAM.has(entity.assetKind)) {
          downstream = 'open';
          todo('downstream', id, id);
        }
      } else if (entity.type === 'facility' && entity.assetKind === null) {
        downstream = 'kind_unknown';
        todo('asset_kind', id, id);
      }

      // Each node counts one time: the point, its direct operators, and the parents above them.
      const above = [...chain].filter((one) => one !== id && !direct.includes(one));
      return {
        entity,
        inMain: main.has(id),
        operator,
        parent,
        downstream,
        complete: [operator, parent, downstream].every(
          (state) => state === 'held' || state === 'nothing_found' || state === 'na',
        ),
        operators: direct,
        parents: above,
        fields: { point: fieldsOf(id), companies: sum(direct), parents: sum(above) },
      };
    });

  // Each point, each of its companies and each parent, one time, the emptiest first.
  const nodes = new Map<string, 'point' | 'company' | 'parent'>();
  for (const p of points) nodes.set(p.entity.id, 'point');
  for (const role of ['company', 'parent'] as const)
    for (const p of points)
      for (const id of role === 'company' ? p.operators : p.parents)
        if (!nodes.has(id)) nodes.set(id, role);

  return {
    mainSize: main.size,
    partyNetworkSize: partyNetwork.size,
    points,
    work: [...work.values()] satisfies Work[],
    nodes: [...nodes]
      .map(([id, role]) => ({ id, role, fields: fieldsOf(id) }))
      .sort((a, b) => a.fields - b.fields || a.id.localeCompare(b.id)),
    /** Each civil group outside the main network, the largest first. */
    isolated: groups.slice(1),
    /** A civil entity that takes its position from a parent: the report does not measure it. */
    inheritedCivil: [...civil.values()].filter(
      (e) => e.geometry === null && e.positionPrecision === 'inherited',
    ).length,
  };
};
