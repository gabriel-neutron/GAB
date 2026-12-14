import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import network from '../../data/ownership-network.json';
import { ContentContext, type ReportContent } from '../../use-content';
import { ReportContext } from '../../use-report';
import { OwnershipPart } from './ownership-part';

describe.each([['en', en]] as const)(
  'the ownership part of the %s page',
  (_lang, copy: ReportContent) => {
    it('draws each party and each link of the named networks in figure 12', () => {
      const part = copy.parts.find((one) => one.slug === 'ownership');
      const html = renderToStaticMarkup(
        <ContentContext.Provider value={copy}>
          <ReportContext.Provider value={{ openNode: () => undefined }}>
            {part === undefined ? null : <OwnershipPart part={part} />}
          </ReportContext.Provider>
        </ContentContext.Provider>,
      );
      const figure = html
        .split('<figure')
        .find((one) => one.includes(copy.ownershipUi.network.table));
      expect(figure).toBeDefined();
      const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      // The name of the evidence is the title of the mark; the short name is the text beside it.
      for (const party of Object.values(network.parties)) {
        expect(figure).toContain(`<title>${escaped(party.name)}`);
        expect(figure).toContain(`>${escaped(party.label)}</text>`);
      }
      const links = network.networks.flatMap((one) => one.links);
      expect(figure?.split('<path d="M').length).toBeGreaterThan(links.length);
      for (const link of links) expect(figure).toContain(`>${escaped(link.label)}</text>`);
    });
  },
);
