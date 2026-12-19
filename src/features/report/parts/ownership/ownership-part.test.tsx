import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import { ContentContext } from '../../use-content';
import { ReportContext } from '../../use-report';
import { OwnershipPart } from './ownership-part';
import {
  groupCounts,
  LEGEND,
  markPlaces,
  nextTip,
  placeCard,
  sectors,
  stateGroups,
} from './state-figure';

const part = en.parts.find((one) => one.slug === 'ownership');
const html = renderToStaticMarkup(
  <ContentContext.Provider value={en}>
    <ReportContext.Provider value={{ openNode: () => undefined }}>
      {part === undefined ? null : <OwnershipPart part={part} />}
    </ReportContext.Provider>
  </ContentContext.Provider>,
);

describe('figure 12 of the ownership part', () => {
  it('gives in its table each group with its share and its count of each kind', () => {
    const words = en.ownershipUi.state;
    for (const g of stateGroups) {
      expect(html).toContain(`<th scope="row">${g.group}</th>`);
      expect(Object.keys(words.shares)).toContain(g.group);
    }
    for (const shape of LEGEND) expect(html).toContain(`>${words.kinds[shape]}</th>`);
  });

  it('draws one mark for each entity, and the sectors do not overlap', () => {
    const marks = stateGroups.reduce(
      (sum, g) => sum + Object.values(g.kinds).reduce((s, n) => s + n, 0),
      0,
    );
    expect(marks).toBe(625);
    const angles = sectors(stateGroups);
    for (let i = 1; i < angles.length; i += 1)
      expect(angles[i]?.[0]).toBeGreaterThan(angles[i - 1]?.[1] ?? 0);
    expect(angles.at(-1)?.[1]).toBeLessThan(2 * Math.PI);
  });

  it('draws the listed entities dark and the others pale, with no more listed than the group has', () => {
    let listed = 0;
    for (const g of stateGroups)
      for (const [kind, n] of Object.entries(g.listed)) {
        expect(n).toBeLessThanOrEqual(g.kinds[kind as keyof typeof g.kinds] ?? 0);
        listed += n;
      }
    expect(listed).toBeGreaterThan(0);
    // One dark and one pale key in the legend, on top of the marks.
    expect(html.match(/<g opacity="1">/g)?.length).toBe(listed + 1);
    expect(html.match(/<g opacity="0.35">/g)?.length).toBe(625 - listed + 1);
  });

  it('keeps the marks of a sector one mark apart and inside the frame', () => {
    const angles = sectors(stateGroups);
    stateGroups.forEach((g, index) => {
      const [a1, a2] = angles[index] ?? [0, 0];
      const count = Object.values(g.kinds).reduce((s, n) => s + n, 0);
      const { places } = markPlaces(count, a1, a2);
      expect(places).toHaveLength(count);
      for (let i = 0; i < places.length; i += 1) {
        const [x, y] = places[i] ?? [0, 0];
        // The viewBox is 1100 wide and starts at y = 110; the legend starts at y = 842. A mark is
        // about 14 units high.
        expect(y).toBeGreaterThan(110 + 7);
        expect(y).toBeLessThan(842 - 7);
        expect(x).toBeGreaterThan(7);
        expect(x).toBeLessThan(1100 - 7);
        for (let j = i + 1; j < places.length; j += 1) {
          const [u, v] = places[j] ?? [0, 0];
          expect(Math.hypot(x - u, y - v)).toBeGreaterThanOrEqual(13.5);
        }
      }
    });
  });

  it('gives each group a button whose card counts are the counts of the data file', () => {
    expect(html.match(/role="button"/g)?.length).toBe(stateGroups.length);
    for (const g of stateGroups) {
      const counts = groupCounts(g);
      expect(counts.total).toBe(Object.values(g.kinds).reduce((s, n) => s + n, 0));
      expect(counts.listed).toBe(Object.values(g.listed).reduce((s, n) => s + n, 0));
      expect(counts.kinds.reduce((s, k) => s + k.n, 0)).toBe(counts.total);
      expect(counts.kinds.reduce((s, k) => s + k.listed, 0)).toBe(counts.listed);
      expect(html).toContain(`aria-label="${g.group}: ${String(counts.total)} `);
    }
  });

  it('keeps the same card while the pointer stays on the same mark', () => {
    const a = { index: 1, mark: { kind: 'field' as const, listed: false } };
    expect(nextTip(a, { index: 1, mark: { kind: 'field', listed: false } })).toBe(a);
    expect(nextTip(a, { index: 1, mark: { kind: 'field', listed: true } })).not.toBe(a);
    expect(nextTip(a, { index: 2 })).toEqual({ index: 2 });
    expect(nextTip(a, null)).toBeNull();
  });

  it('keeps the card inside the screen at each edge', () => {
    const screens = [
      [1280, 800],
      [656, 600],
      [390, 844],
    ] as const;
    for (const [vw, vh] of screens) {
      const w = Math.min(320, vw - 16);
      for (const [x, y] of [
        [0, 0],
        [vw, 0],
        [0, vh],
        [vw, vh],
        [vw / 2, vh / 2],
        [vw / 2 + 15, vh / 2],
      ] as const) {
        const { left, top } = placeCard(x, y, w, 280, vw, vh);
        expect(left).toBeGreaterThanOrEqual(8);
        expect(left + w).toBeLessThanOrEqual(vw - 8);
        expect(top).toBeGreaterThanOrEqual(8);
        expect(top + 280).toBeLessThanOrEqual(vh - 8);
      }
    }
  });
});
