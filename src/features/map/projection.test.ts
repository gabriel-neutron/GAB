import { describe, expect, it } from 'vitest';

import { corpus } from '@/shared/committed-fixture/corpus';
import { entityTypes } from '@/shared/committed-fixture/entity-types';

import { MULTIPOLYGON_ID, POLYGON_ID, areaCorpus } from './area-corpus';
import { indexLines } from './index-tree';
import { entitiesOfType, project, railLegend, railRows } from './projection';

const projection = project(corpus, entityTypes);
const units = entitiesOfType(projection, 'military_unit');

const parent = units.find((unit) => projection.hierarchy.subordinatesOf(unit.id).length > 0);
if (parent === undefined) throw new Error('The committed corpus draws no unit with a subordinate');
const [child] = projection.hierarchy.subordinatesOf(parent.id);
if (child === undefined) throw new Error('The committed corpus draws no subordinate');

const FRAME = { open: true, width: 240 };

const unitRow = (open: ReadonlySet<string>) =>
  railRows(
    railLegend(projection, () => true, open),
    [],
    FRAME,
    true,
  ).types.find((row) => row.type === 'military_unit');

describe('the type rows of the map rail', () => {
  it('words each row with the label of the type and says what the map counts', () => {
    const rows = railRows(
      railLegend(projection, () => true, new Set()),
      [],
      FRAME,
      true,
    ).types;
    for (const row of rows) {
      const facet = projection.facetByType.get(row.type);
      expect(row.label).toBe(facet?.label);
      expect(row.label).not.toContain('_');
      expect(facet?.total ?? 0).toBeGreaterThanOrEqual(facet?.count ?? 0);
      const placedOnly = facet?.count === facet?.total;
      expect(row.figure).toBe(
        placedOnly ? String(facet?.count) : `${String(facet?.count)} of ${String(facet?.total)}`,
      );
    }
    expect(rows.some((row) => row.figure.includes(' of '))).toBe(true);
  });
});

describe('the chain of command on the map rail', () => {
  it('reads the chain of command from the relations between drawn entities', () => {
    expect(projection.hierarchy.subordinatesOf(parent.id)).toContain(child);
  });

  it('counts every entity of a type, whether a unit is open or closed', () => {
    expect(unitRow(new Set())?.count).toBe(units.length);
    expect(unitRow(new Set([parent.id]))?.count).toBe(units.length);
  });

  it('draws every entity on the map, whether a unit is open or closed', () => {
    const closed = railLegend(projection, () => true, new Set()).drawn;
    const open = railLegend(projection, () => true, new Set([parent.id])).drawn;

    expect(closed).toBe(projection.entities.length);
    expect(open).toBe(projection.entities.length);
  });

  it('lists a closed unit alone, and an open one with its subordinate one level under it', () => {
    const closed = indexLines(
      projection,
      railLegend(projection, () => true, new Set()),
      'military_unit',
      '',
      null,
    );
    const open = indexLines(
      projection,
      railLegend(projection, () => true, new Set([parent.id])),
      'military_unit',
      '',
      null,
    );

    expect(closed.map((line) => line.id)).not.toContain(child);
    expect(open.map((line) => [line.id, line.depth])).toContainEqual([child, 1]);
  });

  it('lists a folded match for a search, so the search still reaches it', () => {
    const label = projection.byId.get(child)?.label ?? '';
    const found = indexLines(
      projection,
      railLegend(projection, () => true, new Set()),
      'military_unit',
      label,
      null,
    );

    expect(found.map((line) => [line.id, line.depth])).toEqual([[child, 0]]);
  });

  it('carries the stored width of the rail to the rows', () => {
    expect(
      railRows(
        railLegend(projection, () => true, new Set()),
        [],
        FRAME,
        true,
      ).width,
    ).toBe(240);
  });
});

it('says that the source of a point is not public', () => {
  const first = corpus.positions.find((one) => one.point !== null && one.parentId === null);
  if (first === undefined) throw new Error('the corpus places no entity');
  const held = { ...first, precision: 'approximate', sourcePublic: false };
  const read = project({ ...corpus, positions: [held] }, entityTypes);
  expect(read.entities).toMatchObject([
    { sourcePublic: false, positionFrom: 'approximate position, source not public' },
  ]);
  const unsaid = project({ ...corpus, positions: [{ ...held, precision: null }] }, entityTypes);
  expect(unsaid.entities).toMatchObject([{ positionFrom: 'position source not public' }]);
});

describe('an entity that a polygon locates', () => {
  const read = project(areaCorpus, entityTypes);
  const polygon = read.byId.get(POLYGON_ID);
  const multi = read.byId.get(MULTIPOLYGON_ID);

  it('is drawn once, at a point inside its area, and keeps its area', () => {
    expect(polygon?.area).toHaveLength(1);
    expect(polygon?.lon).toBeGreaterThan(4.02);
    expect(polygon?.lon).toBeLessThan(4.06);
    expect(polygon?.lat).toBeGreaterThan(51.94);
    expect(polygon?.lat).toBeLessThan(51.97);
    expect(polygon?.parentId).toBeNull();
  });

  it('keeps every polygon of a multipolygon', () => {
    expect(multi?.area).toHaveLength(2);
  });

  it('counts in the type and in the drawn total, as a point does', () => {
    const before = projection.facetByType.get('facility')?.count ?? 0;
    expect(read.facetByType.get('facility')?.count).toBe(before + 2);
    expect(read.entities).toHaveLength(projection.entities.length + 2);
  });

  it('leaves a point with no area', () => {
    expect(read.entities.filter((entity) => entity.area === null)).toHaveLength(
      projection.entities.length,
    );
  });

  it('widens the frame to the whole area', () => {
    expect(read.bounds?.[2]).toBeGreaterThanOrEqual(24.8);
    expect(read.bounds?.[3]).toBeGreaterThanOrEqual(59.7);
  });
});
