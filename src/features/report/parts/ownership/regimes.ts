import countsFile from '../../data/ownership-second-test-counts.csv?raw';
import ownersFile from '../../data/ownership-second-test-owners.csv?raw';
import resultFile from '../../data/ownership-second-test.csv?raw';
import { readCsv } from '../../line-panel';

export const REGIMES = ['US', 'EU', 'UK'] as const;
export type Regime = (typeof REGIMES)[number];
export const MEASURES = ['asset freeze', 'sector measure only', 'none'] as const;
export type Measure = (typeof MEASURES)[number];
// The classes of a pair whose owner the regime freezes, in the order of the bar.
export const CLASSES = ['listed', 'meets', 'other', 'none'] as const;
export type PairClass = (typeof CLASSES)[number];
const owners = readCsv(ownersFile);
const counts = readCsv(countsFile);
const result = readCsv(resultFile);

/** The measure of each regime on one owner of the second test. An owner that the file does not
 * hold, or a measure that the figure cannot draw, stops the build. */
export function measuresOf(owner: string): Readonly<Record<Regime, Measure>> {
  const of = (regime: Regime): Measure => {
    const row = owners.find((one) => one['owner'] === owner && one['regime'] === regime);
    const measure = MEASURES.find((one) => one === row?.['measure']);
    if (measure === undefined)
      throw new Error(`regimes: no measure of ${regime} on the owner "${owner}"`);
    return measure;
  };
  return { US: of('US'), EU: of('EU'), UK: of('UK') };
}

/** The pairs of an owner that the regime freezes and of a company that this owner holds, by
 * class. `meets` is the result of the test, after the check against later events: each company of
 * the result has one owner, so it is one pair. `other` holds the pairs with a share below the test
 * and the pairs that the check removed. The classes of a regime that do not sum to its frozen
 * pairs stop the build. */
export const pairsOf = REGIMES.map((regime) => {
  const row = counts.find((one) => one['regime'] === regime);
  const count = (column: string): number => {
    const value = Number(row?.[column]);
    if (row?.[column] === '' || !Number.isInteger(value) || value < 0)
      throw new Error(`regimes: "${column}" of ${regime} is not a count`);
    return value;
  };
  const meets = result.filter((one) => one['regime'] === regime).length;
  const removed = count('share_meets_test') - meets;
  if (removed < 0) throw new Error(`regimes: the result of ${regime} is above its first count`);
  const classes = {
    listed: count('company_listed'),
    meets,
    other: count('share_below_test') + removed,
    none: count('no_share_documented'),
  };
  const frozen = count('owner_frozen');
  if (CLASSES.reduce((sum, one) => sum + classes[one], 0) !== frozen)
    throw new Error(`regimes: the classes of ${regime} do not sum to its frozen pairs`);
  return { regime, frozen, classes };
});
