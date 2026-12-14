import type { CSSProperties } from 'react';
import { useContent } from './use-content';
import { NodeRef } from './node-ref';
import { reportGraph } from './report-graph';

// The glyphs keep their shapes but lose their hues: one neutral ink, the accent on the active row.
const GLYPH = Object.fromEntries(
  [
    'bank',
    'company',
    'event',
    'facility',
    'legal-act',
    'military-unit',
    'person',
    'port',
    'state-body',
    'unknown',
    'vessel',
  ].map((type) => [`--entity-${type}`, 'var(--index-glyph)']),
) as CSSProperties;

// The entity or one of its relations cites a document of a state body of a party to the conflict.
// The words state the origin of a document and rate no source; the entity panel names the document.
const PARTY_WORDS =
  'The entity or one of its relations cites a document of a state body of a party to the conflict.';

function PartyMarks({ id }: { readonly id: string }) {
  const marks = reportGraph.partyMarks(id);
  if (marks === '') return null;
  return (
    <span title={PARTY_WORDS}>
      <span aria-hidden="true"> · {marks}</span>
      <span className="sr-only">{` ${PARTY_WORDS} ${marks}.`}</span>
    </span>
  );
}

/** The nodes of the report, grouped by layer and in the rank order of its layer. Each layer
 * spans the full width as a list in columns: 2 from 768px, 3 from 1024px. */
export function NodeIndex() {
  const { ui, parts } = useContent();
  // The ownership layer lists only the nodes that a part names: section 5 names a party only with a proof.
  const named = new Set(parts.flatMap((part) => part.nodeIds));
  return (
    <section
      id="entities"
      aria-labelledby="entities-title"
      className="border-t border-border pt-6 pb-24"
    >
      <h2 id="entities-title" className="text-report-heading text-balance ">
        {ui.index.title}
      </h2>
      <div className="mt-8 grid gap-12">
        {ui.index.layers.map(({ layer, label }) => {
          const nodes = reportGraph
            .layer(layer)
            .filter((node) => layer !== 'Ownership' || named.has(node.node_id));
          return (
            <section key={layer} aria-labelledby={`entities-${layer}`}>
              <h3
                id={`entities-${layer}`}
                className="font-mono text-report-label uppercase text-label"
              >
                {label}
              </h3>
              <ol
                // An underline shows on hover or focus only; a long name hangs past its glyph.
                className="mt-3 gap-x-8 text-report-small md:columns-2 lg:columns-3 [&_button]:block [&_button]:pl-3.5 [&_button]:-indent-3.5 [&_button]:no-underline [&_button:focus-visible]:underline [&_button:hover]:underline"
              >
                {nodes.map((node) => (
                  <li
                    key={node.node_id}
                    style={GLYPH}
                    className="flex min-h-11 break-inside-avoid items-baseline justify-between gap-3 border-b border-divider py-2.5 [--index-glyph:var(--color-label)] focus-within:[--index-glyph:var(--color-signal)] hover:[--index-glyph:var(--color-signal)]"
                  >
                    <NodeRef id={node.node_id} side="right">
                      {node.name}
                    </NodeRef>
                    <span className="shrink-0 font-mono text-report-label text-label">
                      {node.type}
                      <PartyMarks id={node.node_id} />
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    </section>
  );
}
