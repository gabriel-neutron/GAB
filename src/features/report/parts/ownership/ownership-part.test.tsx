import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import { ContentContext, type ReportContent } from '../../use-content';
import { ReportContext } from '../../use-report';
import { OwnershipPart } from './ownership-part';
import { pairsOf } from './regimes';

describe.each([['en', en]] as const)(
  'the ownership part of the %s page',
  (_lang, copy: ReportContent) => {
    const part = copy.parts.find((one) => one.slug === 'ownership');
    const html = renderToStaticMarkup(
      <ContentContext.Provider value={copy}>
        <ReportContext.Provider value={{ openNode: () => undefined }}>
          {part === undefined ? null : <OwnershipPart part={part} />}
        </ReportContext.Provider>
      </ContentContext.Provider>,
    );
    const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

    it('draws in figure 12 each owner with its three measures, and each count of the bars', () => {
      const figure = html
        .split('<figure')
        .find((one) => one.includes(copy.ownershipUi.regimes.bars));
      expect(figure).toBeDefined();
      const owners = Object.values(copy.ownershipUi.regimes.owners);
      for (const owner of owners) expect(figure).toContain(`>${owner}</th>`);
      // One cell for each regime: the measure is in the cell as words too.
      expect(figure?.split('<td').length).toBe(owners.length * pairsOf.length + 1);
      for (const { frozen, classes } of pairsOf) {
        expect(figure).toContain(`${String(classes.listed)} of ${String(frozen)} `);
        for (const count of Object.values(classes)) expect(figure).toContain(`: ${String(count)}`);
      }
    });

    it('draws each cell of table 1', () => {
      const table = part?.blocks.find((block) => block.kind === 'table')?.table;
      const drawn = html.split('<figure').find((one) => one.includes('<caption'));
      const rows = (table?.groups ?? []).flatMap((group) => [[group.title], ...group.rows]);
      expect(rows.length).toBeGreaterThan(0);
      for (const cell of [...(table?.head ?? []), ...rows.flat()])
        // The mark of a listed party stays on the line of the name.
        expect(drawn).toContain(`>${escaped(cell).replace(/ ●$/, '\u00a0●')}</t`);
    });
  },
);
