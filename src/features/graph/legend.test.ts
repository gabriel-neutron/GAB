import { expect, it } from 'vitest';

import { greyCountsOf, legendOf } from './legend';
import type { ShownCounts } from './shown-counts';

const counts = (byType: [string, number][], byRelationType: [string, number][]): ShownCounts => ({
  entities: { shown: 0, total: 0 },
  relations: { shown: 0, total: 0 },
  byType: new Map(byType.map(([key, shown]) => [key, { shown, total: shown }])),
  byRelationType: new Map(byRelationType.map(([key, shown]) => [key, { shown, total: shown }])),
});

it('lists only the families in view, in the order of the design system', () => {
  const legend = legendOf(
    counts(
      [
        ['company', 2],
        ['vessel', 1],
        ['port', 0],
      ],
      [
        ['sts_with', 1],
        ['owns', 3],
      ],
    ),
  );
  expect(legend.families.map(({ key }) => key)).toEqual(['ownership', 'transfer']);
});

it('counts the grey nodes: a node with no place counts as unplaced and not as an isolate', () => {
  expect(
    greyCountsOf([
      { isolate: true, unplaced: true },
      { isolate: true, unplaced: false },
      { isolate: false, unplaced: false },
    ]),
  ).toEqual({ isolates: 1, unplaced: 1 });
});
