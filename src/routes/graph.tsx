import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { Suspense, use, useMemo, useState } from 'react';

import { readDossier, readRelation } from '@/features/detail/dossier';
import { RelationSidebar, Sidebar } from '@/features/detail/sidebar';
import type { GraphSelection } from '@/features/graph/selection';
import { GraphPage } from '@/features/graph/graph-page';
import { loadEntityCorpus, loadGraphCorpus } from '@/shared/read/corpus';
import { loadLayout } from '@/shared/read/layout';
import type { Corpus, TypeVocabulary } from '@/shared/read/model';
import { loadEntityTypes } from '@/shared/read/vocabulary';

// Departure: the address is the one store of what is examined. A write through the router
// re-renders this route and destroys the canvas, so the canvas controller writes the address
// itself with `history.replaceState`.
export interface GraphSearch {
  /** The entity that is examined. An empty string is the normal state of the graph. */
  readonly entity: string;
  readonly relation: string;
}

/** The words state what the record holds, and never how the application is cut into surfaces. */
const reportOf = (selection: GraphSelection): string => {
  if (selection.kind === 'relation') {
    return 'A relation is selected, and the read holds 0 records for it. The graph draws it, and the detail read does not carry it.';
  }
  return 'An entity is selected, and the read holds 0 records for it. The graph draws it, and the detail read does not carry it.';
};

export const Route = createFileRoute('/graph')({
  // The identity of what is examined lives in the address. The value comes from
  // outside, so it is validated before its first use, and it falls back instead of throwing: a
  // malformed parameter must never take the graph off the screen.
  validateSearch: (search: Record<string, unknown>): GraphSearch => {
    const entity = search['entity'];
    const relation = search['relation'];
    return {
      entity: typeof entity === 'string' ? entity : '',
      relation: typeof relation === 'string' ? relation : '',
    };
  },

  // An empty key never reaches the address bar. The controller reads the address itself, and it
  // writes a clean one, so without this a link into the graph left a pair of keys that the
  // canvas removes on its first act, and the two writers stated two different addresses.
  search: { middlewares: [stripSearchParams({ entity: '', relation: '' })] },

  // The router draws no component until this answer arrives, and every reader below takes the
  // record from here as a value. So no reader on this surface can meet a record that is absent.
  loader: async () => {
    const [corpus, types] = await Promise.all([loadGraphCorpus(), loadEntityTypes()]);
    return { corpus, types, layout: await loadLayout(corpus.entities) };
  },

  component: GraphRoute,
  head: () => ({ meta: [{ title: 'Graph · GAB dataset' }] }),
});

interface SelectionCardProps {
  readonly selection: GraphSelection;
  readonly types: TypeVocabulary;
  /** The corpus of the selection, or the fault of its read. */
  readonly read: Promise<Corpus | Error>;
}

// A read that fails gives its fault as a value, so the card states it and the canvas stays.
const entityRead = (entityId: string): Promise<Corpus | Error> =>
  loadEntityCorpus(entityId).catch((cause: unknown) =>
    cause instanceof Error ? cause : new Error('The record cannot be read.'),
  );

function SelectionCard({ selection, types, read }: SelectionCardProps) {
  const answer = use(read);
  return answer instanceof Error ? (
    <p aria-label="Detail" className="p-2">
      {`The record of the selection cannot be read: ${answer.message}`}
    </p>
  ) : (
    <SelectionDossier selection={selection} types={types} corpus={answer} />
  );
}

interface SelectionDossierProps {
  readonly selection: GraphSelection;
  readonly types: TypeVocabulary;
  readonly corpus: Corpus;
}

function SelectionDossier({ selection, types, corpus }: SelectionDossierProps) {
  // The read is memoised: every other render of this route would walk the whole corpus again.
  const dossier = useMemo(
    () =>
      selection.kind === 'relation'
        ? null
        : // The side panel names no decision, so it reads no history: the entity page does.
          readDossier(corpus, selection.id, types, []),
    [corpus, selection, types],
  );

  const relation = useMemo(
    () => (selection.kind === 'entity' ? null : readRelation(corpus, selection.id)),
    [corpus, selection],
  );

  return dossier !== null ? (
    <Sidebar dossier={dossier} showOn="map" />
  ) : relation !== null ? (
    <RelationSidebar relation={relation} />
  ) : (
    <p aria-label="Detail" className="p-2">
      {reportOf(selection)}
    </p>
  );
}

function GraphRoute() {
  const record = Route.useLoaderData();
  const { types } = record;

  // Do not seed this state from `Route.useSearch()`. The canvas is the authority on what it drew,
  // and a second reader of the address gave the route and the canvas two different answers.
  // `setSelection` is the same function at every render, so the canvas below is mounted one time.
  const [selection, setSelection] = useState<GraphSelection | null>(null);

  // The card reads the claims of one entity: the selected one, or the start of the selected
  // relation, whose claims hold the relation. The read is held for the record and the entity on
  // the screen: `use` must get the same promise at each render, and a new record (a refresh)
  // reads again.
  const readId =
    selection === null
      ? null
      : selection.kind === 'entity'
        ? selection.id
        : (record.corpus.relations.find((one) => one.id === selection.id)?.srcId ?? selection.id);
  const [held, setHeld] = useState<{
    readonly record: typeof record;
    readonly readId: string;
    readonly read: Promise<Corpus | Error>;
  } | null>(null);
  if (readId !== null && (held?.record !== record || held.readId !== readId))
    setHeld({ record, readId, read: entityRead(readId) });

  // The card stands in the island at all times, so a selection never changes the size of the
  // canvas. The page re-renders with the selection, and the live element is held by its own memo.
  const card =
    selection === null || held === null ? (
      <p className="p-2">Select a node or a relation on the graph, or a name in the list.</p>
    ) : (
      <Suspense fallback={<p className="p-2">Reading the record of the selection.</p>}>
        <SelectionCard selection={selection} types={types} read={held.read} />
      </Suspense>
    );

  return (
    <div className="workspace-page">
      <h1 className="sr-only">Graph</h1>
      <GraphPage record={record} onSelect={setSelection} card={card} />
    </div>
  );
}
