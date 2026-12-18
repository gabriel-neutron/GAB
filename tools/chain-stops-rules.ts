// How the ownership chain of each entity under watch ends (#1570, spec #1568, ADR 0040). Pure
// rules, with no database.
//
// A chain starts at one entity under watch and follows the current `owns` relations up. It ends at
// one of the six stops of the spec, and no rule here adds a class:
//   1  the state: a state body, or a designated company of which a state body owns 50% or more;
//   2  a designated party;
//   3  a party that is not designated: a natural person;
//   4  a register was searched, and it does not publish the owner;
//   5  a register was searched, and it holds no record of the company;
//   6  not searched.
// The order at each owner: stop 1, then stop 2, then the climb. At a party with no owner: a person
// ends at stop 2 or 3, and each other party at stop 4 or 5 by its newest search of a register, or
// at stop 6. A search of the held documents only (a record with no register) is no search of a
// register: the chain stays at stop 6.
// - The designation of the entity under watch does not end its own chain: the selection rule makes
//   nearly each entity under watch a designated one.
// - A company never ends at stop 3: no fact of the record shows that a company has no controlling
//   holder.
// - A chain ends at the first party that is a state body or a designated party. So a state body
//   ends a chain at stop 1 with each share, also a small one, and the share class of the chain
//   shows it. A designated company is "of the state" only with a state share of 50% or more: with
//   less, the chain ends at that company, at stop 2, and does not climb.
// - A relation with no end date is current.
// - A ring ends at the party where it closes, as a party with no owner, and the chain says so. A
//   party of a ring that also has an owner outside the ring goes on through that owner, with no
//   mark.
// - An owner that the data does not hold is no step. The result gives the count of such relations.

export type Stop = 1 | 2 | 3 | 4 | 5 | 6;

/** The weakest share of the steps of a chain. `majority`: each step states 50% or more.
 * `minority`: one step states less than 50%. `unknown`: one step states no share, and none states
 * less than 50%. `no_step`: the chain ends at the entity under watch. */
export type ShareClass = 'majority' | 'minority' | 'unknown' | 'no_step';

export type Layer = 'Pay' | 'Finance' | 'Fight';

export interface Party {
  readonly id: string;
  readonly type: string;
}

/** One `owns` relation: the owner holds the owned party. */
export interface Step {
  readonly id: string;
  readonly owner: string;
  readonly owned: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  /** The documents of the relation. */
  readonly sources: readonly string[];
  /** The share in percent, or null when the relation states none. */
  readonly sharePct: number | null;
  /** The documents that state the share. */
  readonly shareSources: readonly string[];
  /** The date that the document gives for the share, or null. */
  readonly shareDocumentDate: string | null;
}

/** One search of a register for the owner of a party. */
export interface RegisterSearch {
  readonly entityId: string;
  readonly case: 'not_published' | 'no_record';
  readonly register: string;
  readonly searchedOn: string;
  /** The time of the record, as a text that sorts by time. */
  readonly createdAt: string;
}

export interface Chain {
  /** The entity under watch. */
  readonly entity: string;
  /** The party where the chain ends. */
  readonly end: string;
  readonly stop: Stop;
  /** The steps from the entity up to the end. */
  readonly steps: readonly Step[];
  readonly share: ShareClass;
  /** The end is a designated party. At stop 1 it is a designated company of the state. */
  readonly endDesignated: boolean;
  /** The chain closed a ring at its end. */
  readonly ring: boolean;
  /** The register and the day of the search, for stops 4 and 5. */
  readonly register: string | null;
  readonly searchedOn: string | null;
}

export interface Watched {
  readonly id: string;
  readonly layer: Layer;
}

export interface EntityResult {
  readonly id: string;
  readonly layer: Layer;
  /** The one stop of all its chains; `several` when its chains end at different stops; `absent`
   * when the database does not hold the entity. */
  readonly stop: Stop | 'several' | 'absent';
  /** The stops of its chains, in order. */
  readonly stops: readonly Stop[];
  /** The weakest share class of its chains. */
  readonly share: ShareClass;
}

const MAJORITY = 50;
// The walk stops with a fault at this count of paths for one entity, so a dense lattice of owners
// never makes a silent long run.
const PATH_LIMIT = 100_000;
const STATE = 'state_body';
const PERSON = 'person';
// The weakest class first.
const WEAKEST: readonly ShareClass[] = ['minority', 'unknown', 'majority', 'no_step'];

const shareOf = (steps: readonly Step[]): ShareClass => {
  if (steps.length === 0) return 'no_step';
  if (steps.some((one) => one.sharePct !== null && one.sharePct < MAJORITY)) return 'minority';
  return steps.some((one) => one.sharePct === null) ? 'unknown' : 'majority';
};

const weakest = (classes: readonly ShareClass[]): ShareClass =>
  WEAKEST.find((one) => classes.includes(one)) ?? 'no_step';

const keyOf = (steps: readonly Step[]): string => steps.map((one) => one.id).join(' ');

export const chainStops = (input: {
  readonly watched: readonly Watched[];
  readonly parties: readonly Party[];
  readonly steps: readonly Step[];
  /** Each party with a designation in force on the day of the measure. */
  readonly designated: ReadonlySet<string>;
  readonly searches: readonly RegisterSearch[];
  /** Each merged id, and the entity that holds it today. */
  readonly aliases: ReadonlyMap<string, string>;
  /** The day of the measure: a relation that ended before it, or starts after it, is not current. */
  readonly today: string;
}) => {
  const now = (id: string): string => input.aliases.get(id) ?? id;
  const typeOf = new Map(input.parties.map((one) => [one.id, one.type]));

  const ownersOf = new Map<string, Step[]>();
  let absentOwners = 0;
  for (const step of input.steps) {
    const current =
      (step.validFrom === null || step.validFrom <= input.today) &&
      (step.validTo === null || step.validTo >= input.today);
    if (!current || step.owner === step.owned) continue;
    if (!typeOf.has(step.owner)) {
      absentOwners += 1;
      continue;
    }
    ownersOf.set(step.owned, [...(ownersOf.get(step.owned) ?? []), step]);
  }

  // The newest search of a register for each party. A merge moves a record to the survivor.
  const searchOf = new Map<string, RegisterSearch>();
  for (const one of input.searches) {
    const id = now(one.entityId);
    const held = searchOf.get(id);
    if (held === undefined || one.createdAt > held.createdAt) searchOf.set(id, one);
  }

  const ofState = (id: string): boolean =>
    (ownersOf.get(id) ?? []).some(
      (step) =>
        typeOf.get(step.owner) === STATE && step.sharePct !== null && step.sharePct >= MAJORITY,
    );

  const chainsOf = (entity: string): Chain[] => {
    // One chain for each end: the path with the fewest steps, then the first by its step ids.
    const found = new Map<string, Chain>();
    const end = (
      at: string,
      steps: readonly Step[],
      stop: Stop,
      more: { ring?: boolean; search?: RegisterSearch } = {},
    ): void => {
      const held = found.get(at);
      const shorter =
        held === undefined ||
        steps.length < held.steps.length ||
        (steps.length === held.steps.length && keyOf(steps) < keyOf(held.steps));
      if (!shorter) return;
      found.set(at, {
        entity,
        end: at,
        stop,
        steps,
        share: shareOf(steps),
        endDesignated: input.designated.has(at),
        ring: more.ring === true,
        register: more.search?.register ?? null,
        searchedOn: more.search?.searchedOn ?? null,
      });
    };
    // shortcut: each path is walked, so a dense lattice of owners costs time; walk each party one
    // time when a real record shows it.
    let paths = 0;
    const walk = (at: string, steps: readonly Step[], seen: ReadonlySet<string>): void => {
      paths += 1;
      if (paths > PATH_LIMIT)
        throw new Error(
          `The entity ${entity} has more than ${String(PATH_LIMIT)} ownership paths.`,
        );
      const type = typeOf.get(at);
      const listed = input.designated.has(at);
      if (type === STATE) {
        end(at, steps, 1);
        return;
      }
      if (steps.length > 0 && listed) {
        end(at, steps, ofState(at) ? 1 : 2);
        return;
      }
      const owners = ownersOf.get(at) ?? [];
      const up = owners.filter((step) => !seen.has(step.owner));
      if (up.length > 0) {
        for (const step of up) walk(step.owner, [...steps, step], new Set([...seen, step.owner]));
        return;
      }
      const ring = owners.length > 0;
      const search = type === PERSON ? undefined : searchOf.get(at);
      const person: Stop = listed ? 2 : 3;
      const register: Stop = search === undefined ? 6 : search.case === 'not_published' ? 4 : 5;
      end(at, steps, type === PERSON ? person : register, {
        ring,
        ...(search === undefined ? {} : { search }),
      });
    };
    walk(entity, [], new Set([entity]));
    return [...found.values()].sort((a, b) => a.end.localeCompare(b.end));
  };

  const chains: Chain[] = [];
  const entities: EntityResult[] = input.watched.map(({ id, layer }) => {
    const entity = now(id);
    if (!typeOf.has(entity))
      return { id, layer, stop: 'absent', stops: [], share: 'no_step' } satisfies EntityResult;
    const own = chainsOf(entity);
    chains.push(...own);
    const stops = [...new Set(own.map((one) => one.stop))].sort();
    const [first] = stops;
    return {
      id: entity,
      layer,
      stop: stops.length === 1 && first !== undefined ? first : 'several',
      stops,
      share: weakest(own.map((one) => one.share)),
    };
  });

  return { entities, chains, absentOwners };
};

export type Result = ReturnType<typeof chainStops>;

const tally = <T>(values: readonly T[], keyOf: (value: T) => string): Record<string, number> => {
  const held: Record<string, number> = {};
  for (const value of values) held[keyOf(value)] = (held[keyOf(value)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(held).sort(([a], [b]) => a.localeCompare(b)));
};

const STOP_KEYS = ['stop1', 'stop2', 'stop3', 'stop4', 'stop5', 'stop6'] as const;

/** The counts of the measure. `readDays` gives the day of the read of each document, or null. */
export const countsOf = (
  { entities, chains, absentOwners }: Result,
  readDays: ReadonlyMap<string, string | null>,
) => {
  const stopKey = (one: EntityResult): string =>
    one.stop === 'several'
      ? 'severalStops'
      : one.stop === 'absent'
        ? 'notInTheDatabase'
        : `stop${String(one.stop)}`;
  // Each key is there, also at zero, so two runs compare line by line.
  const byStop = (list: readonly EntityResult[]): Record<string, number> => ({
    ...Object.fromEntries(STOP_KEYS.map((key) => [key, 0])),
    severalStops: 0,
    notInTheDatabase: 0,
    ...tally(list, stopKey),
  });

  // Each relation counts one time, also when many chains go through it.
  const steps = [
    ...new Map(chains.flatMap((one) => one.steps).map((one) => [one.id, one])).values(),
  ];
  const shares = steps.filter((one) => one.sharePct !== null);
  const ends4and5 = chains.filter((one) => one.stop === 4 || one.stop === 5);

  return {
    /** The denominator: the entities under watch. Each one is in exactly one line of `byEntity`. */
    entitiesUnderWatch: entities.length,
    byEntity: byStop(entities),
    byEntityAndWeakestShare: tally(
      entities.filter((one) => one.stop !== 'absent'),
      (one) => `${stopKey(one)} ${one.share}`,
    ),
    byLayer: Object.fromEntries(
      (['Pay', 'Finance', 'Fight'] as const).map((layer) => [
        layer,
        byStop(entities.filter((one) => one.layer === layer)),
      ]),
    ),
    /** Stop 6 is a count of its own. An entity with several stops is here when one of them is 6. */
    entitiesWithAChainAtStop6: entities.filter((one) => one.stops.includes(6)).length,
    entitiesWithNoOwnerInTheRecord: chains.filter((one) => one.steps.length === 0).length,
    chains: {
      total: chains.length,
      byStop: {
        ...Object.fromEntries(STOP_KEYS.map((key) => [key, 0])),
        ...tally(chains, (one) => `stop${String(one.stop)}`),
      },
      byStopAndWeakestShare: tally(chains, (one) => `stop${String(one.stop)} ${one.share}`),
      stop1ThroughADesignatedStateCompany: chains.filter(
        (one) => one.stop === 1 && one.endDesignated,
      ).length,
      rings: chains.filter((one) => one.ring).length,
      stops4and5ByRegister: tally(
        ends4and5,
        (one) => `stop${String(one.stop)} ${one.register ?? ''}`,
      ),
    },
    steps: {
      total: steps.length,
      withNoSource: steps.filter((one) => one.sources.length === 0).length,
      withNoShare: steps.length - shares.length,
    },
    /** Current ownership relations of the data whose owner the data does not hold: no chain uses
     * them. */
    relationsWithAnOwnerThatTheDataDoesNotHold: absentOwners,
    shares: {
      total: shares.length,
      withNoDocument: shares.filter((one) => one.shareSources.length === 0).length,
      withNoDateOfTheDocument: shares.filter((one) => one.shareDocumentDate === null).length,
      /** No document of the share has a day of the read. */
      withNoDateOfTheRead: shares.filter(
        (one) => !one.shareSources.some((id) => (readDays.get(id) ?? null) !== null),
      ).length,
    },
  };
};
