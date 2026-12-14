import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { en } from './content';
import { NodeIndex } from './node-index';
import nodes from './nodes-data';
import { ContentContext, type ReportContent } from './use-content';
import { ReportContext } from './use-report';

const htmlOf = (copy: ReportContent) =>
  renderToStaticMarkup(
    <ContentContext.Provider value={copy}>
      <ReportContext.Provider value={{ openNode: () => undefined }}>
        <NodeIndex />
      </ReportContext.Provider>
    </ContentContext.Provider>,
  );
const itemsOf = (copy: ReportContent) => htmlOf(copy).split('<li').length - 1;

describe('the node index', () => {
  it('lists the nodes', () => {
    expect(itemsOf(en)).toBeGreaterThan(0);
  });

  it('lists in the ownership layer only the nodes that a part names', () => {
    const html = htmlOf(en);
    expect(html).toContain('Rosneftegaz');
    expect(html).toContain('Gennady Nikolayevich TIMCHENKO');
    // The data holds no party of the ownership layer that part 5 does not name.
    const named = new Set(en.parts.flatMap((part) => part.nodeIds));
    for (const node of nodes.filter((one) => one.layer === 'Ownership'))
      expect(named.has(node.node_id)).toBe(true);
  });

  it('shows the layer names', () => {
    const html = htmlOf(en);
    for (const { label } of en.ui.index.layers) expect(html).toContain(label);
  });
});
