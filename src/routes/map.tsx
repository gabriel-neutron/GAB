import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RelationSidebar, Sidebar } from '@/features/detail/sidebar';
import { readDossier, readRelation } from '@/features/detail/dossier';
import type { MapHandle } from '@/features/map/adapter';
import { MapPage } from '@/features/map/map-page';
import { StrikePopUp } from '@/features/map/strike-pop-up';
import { SelectionPanel } from '@/shared/selection-panel';
import { UnplacedNotice } from '@/features/detail/unplaced-notice';
import { loadEntityCorpus, loadMapCorpus } from '@/shared/read/corpus';
import type { Corpus, TypeVocabulary } from '@/shared/read/model';
import { loadReleaseOrNull } from '@/shared/read/release-record';

// The types that a strike can happen at.
const SITE_TYPES: ReadonlySet<string> = new Set(['facility', 'port']);
import { loadEntityTypes } from '@/shared/read/vocabulary';
import { patchMapWorkspace } from '@/features/map/workspace';

export interface MapSearch {
  /** The entity the analyst selected. An empty string is the normal state of a map. */
  readonly entity: string;
  // Both keys can carry a value at the same time: the map adapter keeps the selected
  // entity when a line is clicked, so the bright lines of that entity stay on the canvas. The
  // chosen relation is the later act, so the panel below draws the relation and not the entity.
  readonly relation: string;
  /** `?chain=1` opens the chain on the globe. The report links to the map with it. */
  readonly chain?: true;
}

export const Route = createFileRoute('/map')({
  // The identity of what is examined lives in the address. The value comes from
  // outside, so it is validated before its first use, and it falls back instead of throwing: a
  // malformed parameter must never take the map off the screen.
  validateSearch: (search: Record<string, unknown>): MapSearch => {
    const entity = search['entity'];
    const relation = search['relation'];
    const chain = search['chain'];
    return {
      entity: typeof entity === 'string' ? entity : '',
      relation: typeof relation === 'string' ? relation : '',
      // The router writes the flag back as `chain=true`, so a reload keeps it.
      ...(chain === true || chain === 1 || chain === '1' ? { chain: true as const } : {}),
    };
  },

  // The adapter reads the chain mode and the projection from the workspace at the mount. The link
  // of the report writes `chain=1`, and the router writes it back as `chain=true`. So only the
  // entry from the report drops a camera from an earlier visit, and a reload keeps the camera.
  beforeLoad: ({ search, location }) => {
    if (search.chain !== true) return;
    const fromReport = new URLSearchParams(location.searchStr).get('chain') === '1';
    patchMapWorkspace({ chain: true, globe: true, ...(fromReport ? { camera: null } : {}) });
  },

  // An empty key never reaches the address bar. **The adapter reads the address itself**, and an
  // empty value that stayed there would be read as an identifier, which was the defect found on
  // the graph.
  search: { middlewares: [stripSearchParams({ entity: '', relation: '' })] },

  // The router draws no component until this answer arrives, and every reader below takes the
  // record from here as a value. So no reader on this surface can meet a record that is absent.
  loader: async () => {
    const [corpus, types] = await Promise.all([loadMapCorpus(), loadEntityTypes()]);
    return { corpus, types };
  },

  component: MapRoute,
  head: () => ({ meta: [{ title: 'Map · GAB dataset' }] }),
});

// A read that fails gives its fault as a value, so the place of the read states it and the map stays.
const faultOf = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error('The record cannot be read.');

interface MapCardProps {
  /** The corpus of the selected entity, or of the start of the selected relation. */
  readonly read: Promise<Corpus | Error>;
  readonly entity: string;
  readonly relation: string;
  readonly types: TypeVocabulary;
  readonly onSelectRelation: (id: string) => void;
}

function MapCard({ read, entity, relation, types, onSelectRelation }: MapCardProps) {
  const corpus = use(read);
  // The side panel names no decision, so it reads no history: the entity page does.
  const dossier = useMemo(
    () => (corpus instanceof Error ? null : readDossier(corpus, entity, types, [])),
    [corpus, entity, types],
  );
  if (corpus instanceof Error)
    return <p className="p-2">{`The record of the selection cannot be read: ${corpus.message}`}</p>;
  const chosen = readRelation(corpus, relation);
  if (chosen !== null) return <RelationSidebar relation={chosen} showOn="graph" />;
  return dossier === null ? null : (
    <Sidebar dossier={dossier} onSelectRelation={onSelectRelation} showOn="graph" />
  );
}

function MapRoute() {
  const { entity, relation } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { corpus, types } = Route.useLoaderData();

  // The address is the one carrier of the selection, and no React state holds a second copy.
  // The list of each callback below must stay `[navigate]`, so the values of this moment arrive
  // through a ref and never through the list.
  const current = useRef({ entity, relation });
  useEffect(() => void (current.current = { entity, relation }), [entity, relation]);

  // The adapter drops an entity or a relation it cannot draw, and the address loses it. So the
  // reason is read at the mount, and it dies with the view or at the next act of the analyst.
  const [unplaced, setUnplaced] = useState<string | null>(() => {
    const opened = readDossier(corpus, entity, types, []);
    if (opened !== null && !opened.drawnOnMap)
      return `${opened.label} has no position, so the map does not show it.`;
    const link = corpus.relations.find((one) => one.id === relation);
    if (link === undefined) return null;
    const placed = new Set(
      corpus.positions.flatMap((at) => (at.point === null ? [] : [at.entityId])),
    );
    return placed.has(link.srcId) && placed.has(link.dstId)
      ? null
      : 'This relation has an end with no position, so the map does not show it.';
  });
  // The notice goes at the next choice of an entity or a relation. A click on the ground with no
  // selection changes no selection, so the adapter calls no listener and the notice stays.

  // `replace: true`: a walk over twenty points would otherwise need twenty presses of the back
  // button to leave the map. It must be the same function at each render, because it is the one
  // prop of the memoised canvas below.
  const handleSelect = useCallback(
    (id: string | null) => {
      // `onSelect` calls a new listener at once with the selection of that moment, so a mount on
      // a plain `/map` would write `?entity=` before the analyst acts. A seed that differs still
      // writes: `adapter.ts` drops a restored identifier it cannot draw, and the address loses it.
      if (id !== null) setUnplaced(null);
      if ((id ?? '') === current.current.entity) return;
      // A new entity ends the choice of a relation: `adapter.ts` holds that rule for a click on
      // the canvas, but a click on the sidebar list picks a relation with no call into the
      // adapter, so this route must hold the rule too, or the panel keeps naming the old relation.
      void navigate({
        search: (previous: MapSearch): MapSearch => ({
          ...previous,
          entity: id ?? '',
          relation: '',
        }),
        replace: true,
      });
    },
    [navigate],
  );

  // The map adapter calls this with `null` when a click on a point or on the ground ends
  // the choice, so this route holds no second rule for that. The subscription delivers the choice
  // of the mount first, so a relation the canvas cannot draw arrives as `null` and leaves.
  const handleChooseRelation = useCallback(
    (id: string | null) => {
      if (id !== null) setUnplaced(null);
      if ((id ?? '') === current.current.relation) return;
      void navigate({
        search: (previous: MapSearch): MapSearch => ({ ...previous, relation: id ?? '' }),
        replace: true,
      });
    },
    [navigate],
  );

  // A stale identifier gives `null`, the route composes no sidebar, and the canvas keeps the full
  // width. There is no "not found" screen here: the map is still the answer. The read is memoised
  // because every other render of this route would otherwise walk the whole corpus again.
  // This record holds only what the canvas draws. The card below reads the claims of the selection.
  const dossier = useMemo(() => readDossier(corpus, entity, types, []), [corpus, entity, types]);

  const chosen = useMemo(
    () => corpus.relations.find((one) => one.id === relation) ?? null,
    [corpus, relation],
  );
  // The claims of the start of a relation hold the relation.
  const readId = chosen?.srcId ?? (dossier?.drawnOnMap === true ? entity : null);
  // `use` must get the same promise at each render. A new record, after a refresh, reads again.
  const [held, setHeld] = useState<{
    readonly corpus: Corpus;
    readonly readId: string;
    readonly read: Promise<Corpus | Error>;
  } | null>(null);
  if (readId !== null && (held?.corpus !== corpus || held.readId !== readId))
    setHeld({ corpus, readId, read: loadEntityCorpus(readId).catch(faultOf) });
  // A selection that closes drops its read, so the same selection reads again after a fault.
  if (readId === null && held !== null) setHeld(null);
  const read = readId === null ? null : (held?.read ?? null);

  // No React re-render inside the tree that wraps the live element. Without this memo a selection
  // change would rebuild the element that owns the canvas. The list holds the three props the
  // canvas takes, and the record is the only one a selection cannot change.
  const map = useRef<MapHandle | null>(null);
  const canvas = useMemo(
    () => (
      <MapPage
        corpus={corpus}
        types={types}
        onSelect={handleSelect}
        onChooseRelation={handleChooseRelation}
        mapRef={map}
      />
    ),
    [corpus, types, handleSelect, handleChooseRelation],
  );

  // The close control ends the selection on the canvas and in the address. The canvas call alone
  // misses a relation chosen from the list of the panel, which has no call into the canvas.
  const close = useCallback(() => {
    map.current?.select(null);
    setUnplaced(null);
    void navigate({ search: { entity: '', relation: '' }, replace: true });
  }, [navigate]);

  const card =
    read !== null ? (
      <Suspense fallback={<p className="p-2">Reading the record of the selection.</p>}>
        <MapCard
          read={read}
          entity={entity}
          relation={relation}
          types={types}
          onSelectRelation={handleChooseRelation}
        />
      </Suspense>
    ) : unplaced === null ? null : (
      <UnplacedNotice words={unplaced} />
    );

  // The release is read at the first selection of a site only, because the map itself does not
  // need it. A read that fails gives its fault as a value, so the pop-up states it and the map stays.
  const site = dossier !== null && SITE_TYPES.has(dossier.type);
  const release = useMemo(
    () => (site ? loadReleaseOrNull(entity).catch(faultOf) : null),
    [site, entity],
  );
  // The pop-up closes for one selection. A new selection, or the same site again after a
  // deselection, opens it again.
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const closePopUp = useCallback(() => setClosedFor(entity), [entity]);
  if (entity === '' && closedFor !== null) setClosedFor(null);

  // The row states a height. A flex row of automatic height grows to the tallest item, so
  // `overflow-y-auto` on the sidebar gives no scroll and the window scrolls both panes together.
  // `h-full` and not a calculation: the root layout gives `<main>` the rest of the height.
  return (
    <div className="flex h-full overflow-hidden">
      <div className="relative min-h-0 min-w-0 flex-1">
        {canvas}
        {release === null || dossier?.drawnOnMap !== true || closedFor === entity ? null : (
          <Suspense fallback={null}>
            <StrikePopUp key={entity} siteId={entity} read={release} onClose={closePopUp} />
          </Suspense>
        )}
      </div>
      <SelectionPanel
        shown={card === null ? null : `${entity}:${relation}`}
        onClose={close}
        className="md:w-80 md:shrink-0 md:border-l"
      >
        {card}
      </SelectionPanel>
    </div>
  );
}
