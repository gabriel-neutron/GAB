import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import { ContentContext } from '../../use-content';
import { ReportContext } from '../../use-report';
import { OwnershipPart } from './ownership-part';
import { LEGEND, sectors, stateGroups } from './state-figure';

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
});
