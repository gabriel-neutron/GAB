import { expect, test } from 'vitest';

import {
  chainStops,
  countsOf,
  type RegisterSearch,
  type Step,
  type Watched,
} from './chain-stops-rules.ts';
import { percentOf } from './chain-stops.ts';

const TODAY = '2026-12-11';

const party = (id: string, type = 'company') => ({ id, type });
const owns = (owner: string, owned: string, more: Partial<Step> = {}): Step => ({
  id: `${owner}>${owned}`,
  owner,
  owned,
  validFrom: null,
  validTo: null,
  sources: ['doc'],
  sharePct: null,
  shareSources: [],
  shareDocumentDate: null,
  ...more,
});
const searched = (
  entityId: string,
  kind: RegisterSearch['case'],
  createdAt = '2026-12-01',
): RegisterSearch => ({
  entityId,
  case: kind,
  register: 'ru_egrul',
  searchedOn: '2026-12-01',
  createdAt,
});
const watch = (...ids: string[]): Watched[] => ids.map((id) => ({ id, layer: 'Pay' }));

// One chain for each stop. Each entity under watch is designated, as the selection rule makes it.
const parties = [
  party('ministry', 'state_body'),
  party('of-state'),
  party('listed-holder'),
  party('of-listed'),
  party('owner-person', 'person'),
  party('of-person'),
  party('joint-stock'),
  party('unknown-to-register'),
  party('never-searched'),
  party('local-search-only'),
];
const steps = [
  owns('ministry', 'of-state', { sharePct: 100, shareSources: ['report'] }),
  owns('listed-holder', 'of-listed', { sharePct: 51, shareSources: ['report'] }),
  owns('owner-person', 'of-person', { sources: [] }),
];
const base = {
  parties,
  steps,
  designated: new Set([
    'of-state',
    'listed-holder',
    'of-listed',
    'of-person',
    'joint-stock',
    'unknown-to-register',
    'never-searched',
  ]),
  searches: [
    searched('joint-stock', 'not_published'),
    searched('unknown-to-register', 'no_record'),
  ],
  aliases: new Map<string, string>(),
  today: TODAY,
};
const stopOf = (result: ReturnType<typeof chainStops>, id: string) =>
  result.entities.find((one) => one.id === id)?.stop;

test('one chain for each of the six stops', () => {
  const result = chainStops({
    ...base,
    watched: watch(
      'of-state',
      'of-listed',
      'of-person',
      'joint-stock',
      'unknown-to-register',
      'never-searched',
    ),
  });
  expect(result.entities.map((one) => [one.id, one.stop])).toStrictEqual([
    ['of-state', 1],
    ['of-listed', 2],
    ['of-person', 3],
    ['joint-stock', 4],
    ['unknown-to-register', 5],
    ['never-searched', 6],
  ]);
  const counts = countsOf(result, new Map([['report', '2026-11-01']]));
  expect(counts.entitiesUnderWatch).toBe(6);
  expect(counts.byEntity).toStrictEqual({
    stop1: 1,
    stop2: 1,
    stop3: 1,
    stop4: 1,
    stop5: 1,
    stop6: 1,
    severalStops: 0,
    notInTheDatabase: 0,
  });
  expect(counts.chains.stops4and5ByRegister).toStrictEqual({
    'stop4 ru_egrul': 1,
    'stop5 ru_egrul': 1,
  });
  // The step of the person has no source and no share. The two other steps have a share.
  expect(counts.steps).toStrictEqual({ total: 3, withNoSource: 1, withNoShare: 1 });
  expect(counts.shares).toStrictEqual({
    total: 2,
    withNoDocument: 0,
    withNoDateOfTheDocument: 2,
    withNoDateOfTheRead: 0,
  });
});

test('a search of the held documents only leaves the chain at stop 6', () => {
  // A record with no register is no RegisterSearch, so the rules never get it.
  const result = chainStops({ ...base, watched: watch('local-search-only') });
  expect(stopOf(result, 'local-search-only')).toBe(6);
  expect(countsOf(result, new Map()).entitiesWithAChainAtStop6).toBe(1);
});

test('the lines by entity sum to the denominator, and stop 6 is never inside stop 4 or 5', () => {
  const result = chainStops({
    ...base,
    parties: [...parties, party('two-owners'), party('holder-a'), party('holder-b')],
    steps: [...steps, owns('holder-a', 'two-owners'), owns('holder-b', 'two-owners')],
    searches: [...base.searches, searched('holder-a', 'not_published')],
    watched: watch('two-owners', 'joint-stock', 'never-searched', 'gone'),
  });
  const counts = countsOf(result, new Map());
  // holder-a ends at stop 4 and holder-b at stop 6: the entity is in neither line.
  expect(counts.byEntity).toMatchObject({
    stop4: 1,
    stop6: 1,
    severalStops: 1,
    notInTheDatabase: 1,
  });
  expect(Object.values(counts.byEntity).reduce((sum, one) => sum + one, 0)).toBe(
    counts.entitiesUnderWatch,
  );
  expect(counts.entitiesWithAChainAtStop6).toBe(2);
  expect(counts.chains.byStop).toMatchObject({ stop4: 2, stop5: 0, stop6: 2 });
});

test('the newest search of a register decides, and a merge moves it to the survivor', () => {
  const result = chainStops({
    ...base,
    parties: [party('survivor')],
    steps: [],
    searches: [
      searched('absorbed', 'no_record', '2026-12-01'),
      searched('survivor', 'not_published', '2026-12-05'),
    ],
    aliases: new Map([['absorbed', 'survivor']]),
    watched: watch('absorbed'),
  });
  expect(result.entities).toMatchObject([{ id: 'survivor', stop: 4 }]);
});

test('the state comes before a designation, and only with 50% or more', () => {
  const order = (sharePct: number | null) =>
    chainStops({
      ...base,
      parties: [party('state', 'state_body'), party('state-company'), party('daughter')],
      steps: [owns('state', 'state-company', { sharePct }), owns('state-company', 'daughter')],
      designated: new Set(['state-company', 'daughter']),
      watched: watch('daughter'),
    }).chains[0];
  expect(order(75)).toMatchObject({ stop: 1, end: 'state-company', endDesignated: true });
  expect(order(20)).toMatchObject({ stop: 2, end: 'state-company' });
  expect(order(null)).toMatchObject({ stop: 2, end: 'state-company' });
});

test('the weakest share of the steps is the class of the chain', () => {
  const classOf = (first: number | null, second: number | null) =>
    chainStops({
      ...base,
      parties: [party('top', 'person'), party('middle'), party('low')],
      steps: [
        owns('top', 'middle', { sharePct: first }),
        owns('middle', 'low', { sharePct: second }),
      ],
      designated: new Set(['low']),
      watched: watch('low'),
    }).chains[0]?.share;
  expect(classOf(60, 50)).toBe('majority');
  expect(classOf(60, null)).toBe('unknown');
  expect(classOf(null, 49)).toBe('minority');
});

test('a ring ends, a relation that ended is no step, and two paths to one end are one chain', () => {
  const ring = chainStops({
    ...base,
    parties: [party('a'), party('b')],
    steps: [owns('a', 'b'), owns('b', 'a')],
    designated: new Set(['b']),
    watched: watch('b'),
  });
  expect(ring.chains).toMatchObject([{ end: 'a', stop: 6, ring: true }]);

  const ended = chainStops({
    ...base,
    parties: [party('old', 'person'), party('sold')],
    steps: [owns('old', 'sold', { validTo: '2025-01-01' })],
    watched: watch('sold'),
  });
  expect(ended.chains).toMatchObject([{ end: 'sold', stop: 6, steps: [] }]);

  const diamond = chainStops({
    ...base,
    parties: [party('top', 'person'), party('left'), party('right'), party('low')],
    steps: [owns('top', 'left'), owns('top', 'right'), owns('left', 'low'), owns('right', 'low')],
    designated: new Set(['low']),
    watched: watch('low'),
  });
  expect(diamond.chains).toHaveLength(1);
  expect(diamond.chains[0]?.steps.map((one) => one.id)).toStrictEqual(['left>low', 'top>left']);
});

test('an entity under watch that is a person or a state body is the end of its own chain', () => {
  const result = chainStops({
    ...base,
    parties: [party('listed', 'person'), party('body', 'state_body')],
    steps: [],
    designated: new Set(['listed']),
    watched: watch('listed', 'body'),
  });
  expect(result.entities.map((one) => one.stop)).toStrictEqual([2, 1]);
});

test('a share is a number or a plain decimal text', () => {
  expect(percentOf(40.4)).toBe(40.4);
  expect(percentOf('38.37')).toBe(38.37);
  expect(percentOf('about half')).toBeNull();
  expect(percentOf(undefined)).toBeNull();
});

test('the measure runs on the files of a release, with no database', async () => {
  const { releaseMeasure, summaryOf } = await import('./chain-stops.ts');
  const relation = (id: string, type: string, from: string, to: string, more = {}) => ({
    id,
    type,
    from_id: from,
    to_id: to,
    valid_from: '',
    valid_to: '',
    document_ids: 'doc_a',
    ...more,
  });
  const claim = (id: string, attribute: string, value: string, more = {}) => ({
    claim_id: `${id}/${attribute}`,
    subject_kind: 'relation',
    subject_id: id,
    attribute,
    value,
    document_id: 'doc_a',
    document_read_on: '2026-10-25',
    ...more,
  });
  const measure = releaseMeasure(
    {
      entities: [
        { id: 'state', type: 'state_body' },
        { id: 'held', type: 'company' },
        { id: 'free', type: 'company' },
        { id: 'act', type: 'legal_act' },
      ],
      relations: [
        relation('r1', 'owns', 'state', 'held'),
        relation('r2', 'owns', 'state', 'free', { document_ids: '' }),
        relation('r3', 'designated_by', 'held', 'act'),
      ],
      claims: [
        claim('r1', 'share_pct', '100'),
        // The older key of the date of the document counts when the newer one is absent.
        claim('r1', 'share_as_of', '2024-12-31'),
        // The owner of `free` sold it before the day of the release.
        claim('r2', 'valid_to', '2026-01-01'),
      ],
    },
    watch('held', 'free'),
    '2026-11-30',
  );
  expect(measure.result.entities.map((one) => one.stop)).toStrictEqual([1, 6]);
  const summary = summaryOf(measure, 'a release', 'now', 'the release');
  expect(summary.steps).toStrictEqual({ total: 1, withNoSource: 0, withNoShare: 0 });
  expect(summary.shares).toStrictEqual({
    total: 1,
    withNoDocument: 0,
    withNoDateOfTheDocument: 0,
    withNoDateOfTheRead: 0,
  });
});

test('an owner that the data does not hold is no step, and it is counted', () => {
  const result = chainStops({
    ...base,
    steps: [...steps, owns('not-held', 'never-searched')],
    watched: watch('never-searched'),
  });
  expect(result.chains).toMatchObject([{ end: 'never-searched', stop: 6, steps: [] }]);
  expect(countsOf(result, new Map()).relationsWithAnOwnerThatTheDataDoesNotHold).toBe(1);
});
