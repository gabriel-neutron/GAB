import raw from '../../data/chain-ends.csv?raw';
import { readCsv } from '../../line-panel';

const LAYERS = ['All', 'Pay', 'Finance', 'Fight'] as const;
export type LayerName = (typeof LAYERS)[number];
const GROUPS = ['searched', 'notSearched'] as const;
export type Group = (typeof GROUPS)[number];

export interface ReasonClass {
  readonly name: string;
  readonly group: Group;
  readonly entities: number;
}

export interface LayerEnds {
  /** The denominator of each stop of the layer. */
  readonly entities: number;
  /** The entities at stops 1 to 6, in this order. */
  readonly stops: readonly number[];
  /** The entities at stop 6 of each group. The two groups sum to stop 6. */
  readonly groups: Readonly<Record<Group, number>>;
  /** The entities at stop 6 by class of reason, in the order of the file. */
  readonly classes: readonly ReasonClass[];
}

const oneOf = <T extends string>(
  list: readonly T[],
  value: string | undefined,
  what: string,
): T => {
  const found = list.find((one) => one === value);
  if (found === undefined) throw new Error(`chain-ends: "${String(value)}" is no ${what}`);
  return found;
};

const sum = (values: readonly number[]): number => values.reduce((total, one) => total + one, 0);

/** Reads where the ownership chains end, by layer. A bad count, an unknown layer or group, a
 * layer with no row, a row that is there two times, two days or two sets, or a stop or a class of
 * "All" that is not the sum of the three layers stops the build. */
export function readChainEnds(text: string) {
  const seen = new Set<string>();
  const rows = readCsv(text).map((row) => {
    const key = [row['layer'], row['stop'], row['class']].join(' ');
    if (seen.has(key)) throw new Error(`chain-ends: the row "${key}" is there two times`);
    seen.add(key);
    const entities = Number(row['entities']);
    const stop = Number(row['stop']);
    if (row['entities'] === '' || !Number.isInteger(entities) || entities < 0)
      throw new Error(`chain-ends: "${String(row['entities'])}" is not a count`);
    if (!Number.isInteger(stop) || stop < 1 || stop > 6)
      throw new Error(`chain-ends: "${String(row['stop'])}" is no stop`);
    return {
      layer: oneOf(LAYERS, row['layer'], 'layer'),
      stop,
      group: stop === 6 ? oneOf(GROUPS, row['group'], 'group') : undefined,
      name: row['class'] ?? '',
      entities,
      day: row['day'] ?? '',
      set: row['set'] ?? '',
    };
  });
  const only = (values: readonly string[], what: string): string => {
    const [first = '', ...more] = [...new Set(values)];
    if (first === '' || more.length > 0) throw new Error(`chain-ends: not one ${what}`);
    return first;
  };
  const layers = new Map(
    LAYERS.map((layer) => {
      const own = rows.filter((row) => row.layer === layer);
      if (own.length === 0) throw new Error(`chain-ends: no row for the layer ${layer}`);
      const classes = own.flatMap((row) =>
        row.group === undefined
          ? []
          : [{ name: row.name, group: row.group, entities: row.entities }],
      );
      const ends: LayerEnds = {
        entities: sum(own.map((row) => row.entities)),
        stops: [1, 2, 3, 4, 5, 6].map((stop) =>
          sum(own.filter((row) => row.stop === stop).map((row) => row.entities)),
        ),
        groups: {
          searched: sum(
            classes.filter((one) => one.group === 'searched').map((one) => one.entities),
          ),
          notSearched: sum(
            classes.filter((one) => one.group === 'notSearched').map((one) => one.entities),
          ),
        },
        classes,
      };
      return [layer, ends] as const;
    }),
  );
  const of = (layer: LayerName): LayerEnds => {
    const ends = layers.get(layer);
    if (ends === undefined) throw new Error(`chain-ends: no layer ${layer}`);
    return ends;
  };
  const all = of('All');
  const parts = LAYERS.filter((layer) => layer !== 'All').map(of);
  all.stops.forEach((count, index) => {
    if (count !== sum(parts.map((one) => one.stops[index] ?? 0)))
      throw new Error(
        `chain-ends: stop ${String(index + 1)} of "All" is not the sum of the layers`,
      );
  });
  for (const one of all.classes) {
    const inLayers = parts.flatMap((part) => part.classes.filter((row) => row.name === one.name));
    if (one.entities !== sum(inLayers.map((row) => row.entities)))
      throw new Error(`chain-ends: the class ${one.name} of "All" is not the sum of the layers`);
  }
  return {
    /** The day when the chains were read in the record. */
    day: only(
      rows.map((row) => row.day),
      'day',
    ),
    /** The data release that gives the entities under watch. */
    set: only(
      rows.map((row) => row.set),
      'set',
    ),
    layers: LAYERS,
    of,
  };
}

// Two exports for one job: the reader is exported for its test, and the page reads the value.
/** Where the chains of the entities under watch end, from the data file of the count command. */
export const chainEnds = readChainEnds(raw);
