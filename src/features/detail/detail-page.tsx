import { MapPin, Waypoints } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import type { AttributeEdit } from '@gab/proposal/attribute-value';

import type { DocId } from '@/shared/read/model';
import { cn } from '@/shared/lib/utils';
import { KeyValue } from '@/shared/page/key-value';
import { ReadingPage } from '@/shared/page/reading-page';
import { SaidLine } from '@/shared/said-line';
import { Button } from '@/shared/ui/button';
import { useWriterOnline } from '@/shared/write/writer-status';

import { claimHref, surfaceHref, vesselHref } from './address';
import { Band } from './band';
import type { TypedValue } from './claims';
import { DeleteControl } from './delete-control';
import { draftsAfterSave, pendingEdit, recordCells, typedInto, type Drafts } from './draft';
import type { Dossier, SourceRef } from './dossier';
import { EditSwitch, type DetailView } from './edit-switch';
import { EntityHeader } from './entity-header';
import { EventLane } from './event-lane';
import { SourceMark } from './mark';
import { NewClaim } from './new-claim';
import { NewRelation } from './new-relation';
import { Origin } from './origin';
import { Pending } from './pending';
import { Rail } from './rail';
import { EntityRecord } from './record';
import { Relations } from './relations';
import { Rename } from './rename';
import { SaveBar } from './save-bar';
import { saveClaims, saveSaid, type SaveState } from './save';
import { GHOST_LINK } from './style';
import { LabelBadge } from '@/shared/page/label-badge';
import { UnitOrigin } from './unit-origin';
import { VesselIds } from './vessel-ids';
import {
  changeStructure,
  structureSaid,
  type StructureAct,
  type StructureState,
} from './structure';

interface DetailPageProps {
  readonly dossier: Dossier;
  /** The source named by `?src=`, read once by the route. `null` is the normal arrival. */
  readonly arrivedAtSource: DocId | null;
  /** Read the record again, so the page draws what landed. The route holds the router. */
  readonly onSaved: () => Promise<void>;
  /** The entity is gone, so this page draws nothing. The route decides where the analyst goes. */
  readonly onDeleted: () => Promise<void>;
}

interface SourceSelection {
  readonly source: DocId | null;
  readonly count: number;
}

const IDLE: SaveState = { step: 'idle' };
const NO_ACT: StructureState = { step: 'idle' };

// Two live regions stand on this page, and a reader needs to know which one spoke.
const STRUCTURE_SAYS = 'The shape of the record';

export function DetailPage({ dossier, arrivedAtSource, onSaved, onDeleted }: DetailPageProps) {
  // Departure: the active source is never written back to the address. Two writers of one
  // identity fight.
  const [selection, setSelection] = useState<SourceSelection>({
    source: arrivedAtSource,
    count: 0,
  });
  const activeSource = selection.source;

  const onSelectSource = (source: DocId): void => {
    setSelection((current) => ({ source, count: current.count + 1 }));
  };

  // A half-typed value dies with the view. An identifier restored from storage three days later
  // is worse than one that was lost, because nothing on the screen says how old it is.
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const [save, setSave] = useState<SaveState>(IDLE);

  // Making a relation, destroying an element and saving a claim are one queue. Two acts in
  // flight at once would write two proposals against a record the first one has already moved,
  // and a delete that lands on a claim in flight destroys the row that claim was written to.
  const [structure, setStructure] = useState<StructureState>(NO_ACT);
  // Until the reload lands, the page draws the record from before the act. A control left open
  // in that time offers a second act on an element that is already gone.
  const [reloading, setReloading] = useState(false);
  const busy = structure.step === 'working' || save.step === 'working' || reloading;

  // A draft outlives a move to the reading view, which draws the stored record. A switch that
  // threw the draft away would lose the one thing the analyst typed.
  const [view, setView] = useState<DetailView>('reading');
  // The edit entries need the write service. When it goes offline, the page draws the record.
  const writerOnline = useWriterOnline();
  const writing = view === 'writing' && writerOnline;

  const said = structureSaid(structure);

  const cells = recordCells(dossier.rows, writing ? drafts : null);
  const edit = pendingEdit(dossier.rows, drafts);

  // A keystroke clears the sentence of the last act, and never the act in flight: the step in
  // flight is what disables the button, and a second act for one value writes a second proposal.
  const onEdit = (key: string, typed: TypedValue): void => {
    setSave((current) => (current.step === 'working' ? current : IDLE));
    setDrafts(typedInto(dossier.rows, drafts, key, typed));
  };

  // Departure: a reload that fails is dropped here. The route draws its own failed read, and the
  // lock lifts in both cases, so the page never stays locked.
  const reloadAfterSigned = async (reload: () => Promise<void>): Promise<void> => {
    setReloading(true);
    await reload().catch(() => undefined);
    setReloading(false);
  };

  // A save is an event handler and never an effect. The record is read again on the way out, so
  // the page draws the value that landed and not the value that was sent. A second click while
  // one act is in flight writes a second proposal for the same value, so the step guards too.
  const onSave = (): void => {
    if (!edit.ready || busy) return;
    const sent = drafts;
    const act = edit.attrs;
    setSave({ step: 'working' });
    void saveClaims(dossier.entityId, act).then(async (state) => {
      setSave(state);
      if (state.step !== 'done') return;
      setDrafts((current) => draftsAfterSave(current, sent, act));
      await reloadAfterSigned(onSaved);
    });
  };

  // A minted claim is its own act, as a new relation is. It carries a key the record does not
  // hold, so no draft of the record stands for it and none is cleared when it lands.
  const onMint = async (attrs: AttributeEdit): Promise<SaveState> => {
    if (busy) return IDLE;
    setSave({ step: 'working' });
    const state = await saveClaims(dossier.entityId, attrs);
    setSave(state);
    if (state.step === 'done') void reloadAfterSigned(onSaved);
    return state;
  };

  // A deleted entity leaves no page to draw, so the route takes the analyst away. Every other
  // act reads the record again, and the page then draws what landed and not what was sent.
  const sendStructure = async (act: StructureAct): Promise<StructureState> => {
    if (busy) return NO_ACT;
    setStructure({ step: 'working', deed: act.op });
    const state = await changeStructure(act);
    setStructure(state);
    if (state.step === 'done')
      void reloadAfterSigned(act.op === 'delete_entity' ? onDeleted : onSaved);
    return state;
  };

  const onStructure = (act: StructureAct): void => {
    void sendStructure(act);
  };

  const mark = (sources: readonly SourceRef[]): ReactNode => (
    <SourceMark sources={sources} activeSource={activeSource} onSelectSource={onSelectSource} />
  );

  const facts = dossier.facts;
  // A row links its claim page only where the release holds that claim.
  const claimed = new Set(facts?.claimIds ?? []);
  const claimOf = (id: string): string | null => (claimed.has(id) ? claimHref(id) : null);
  const claimOfKey = (key: string): string | null => claimOf(`${dossier.entityId}/${key}`);
  const events = facts?.events ?? null;
  const decidedBy = facts?.label?.origin ?? dossier.decision;
  const licence = facts?.label?.licence ?? null;
  const imo = facts?.imo ?? null;
  const location = facts?.location ?? null;
  const address = facts?.address ?? null;
  const merged = facts?.merged ?? [];
  const detail = (
    <>
      {dossier.identity === null ? null : <VesselIds identity={dossier.identity} />}
      {/* The words say what the entity IS and not what a reader may do with it: this position was
          borrowed, from which parents, and on which affiliation and date the record stands. */}
      <UnitOrigin
        positionFrom={dossier.positionFrom}
        positionChain={dossier.positionChain}
        affiliation={dossier.affiliation}
        // Each source card of this page gives its own day.
        sourceDay={null}
      />
    </>
  );

  return (
    <ReadingPage>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <EntityHeader dossier={dossier}>{detail}</EntityHeader>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* The map link is drawn only where the map draws the entity. A link that opens a
              surface which then selects nothing states a position the record does not hold. */}
          <nav aria-label="This entity on a canvas" className="flex gap-2">
            <Button asChild variant="outline">
              <a href={surfaceHref('graph', dossier.entityId)} aria-label="Show on the graph">
                <Waypoints aria-hidden="true" />
                Graph
              </a>
            </Button>
            {dossier.drawnOnMap ? (
              <Button asChild variant="outline">
                <a href={surfaceHref('map', dossier.entityId)} aria-label="Show on the map">
                  <MapPin aria-hidden="true" />
                  Map
                </a>
              </Button>
            ) : null}
          </nav>
          {writerOnline ? <EditSwitch view={view} busy={busy} onSwitch={setView} /> : null}
          {writing ? (
            <DeleteControl
              name={dossier.label}
              busy={busy}
              onDelete={() => {
                onStructure({ op: 'delete_entity', targetId: dossier.entityId });
              }}
            />
          ) : null}
        </div>
      </div>

      <KeyValue
        entries={[
          ...(imo === null
            ? []
            : [
                {
                  key: 'Timeline',
                  value: (
                    <a className={GHOST_LINK} href={vesselHref(imo)}>
                      {`IMO ${imo}`}
                    </a>
                  ),
                },
              ]),
          {
            key: 'Origin',
            value: (
              <Origin
                sources={dossier.entitySources}
                cards={dossier.sources}
                documentIds={facts?.documentIds ?? []}
                mark={mark}
              />
            ),
          },
          ...(location === null ? [] : [{ key: 'How the place was found', value: location }]),
          ...(decidedBy === null
            ? []
            : [{ key: 'Decided by', value: <LabelBadge label={decidedBy} /> }]),
        ]}
      />
      <details className="text-body-sm">
        <summary className="cursor-pointer text-label">Identifier and licence</summary>
        <div className="pt-1">
          <KeyValue
            entries={[
              // A double click stops at each hyphen of the value, so one click selects all of it.
              {
                key: 'Identifier',
                value: <span className="select-all">{dossier.entityId}</span>,
                figure: true,
              },
              ...(licence === null ? [] : [{ key: 'Licence', value: licence }]),
              ...(address === null
                ? []
                : [{ key: 'Permanent address', value: address, figure: true as const }]),
              ...(merged.length === 0
                ? []
                : [
                    {
                      key: 'Merged identifiers',
                      value: merged.map((id) => <p key={id}>{id}</p>),
                      figure: true as const,
                    },
                  ]),
            ]}
          />
        </div>
      </details>

      {writing ? (
        <div className="flex flex-col gap-4 border-t border-divider pt-4">
          <Rename
            entityId={dossier.entityId}
            stored={{ label: dossier.label, type: dossier.type }}
            choices={dossier.typeChoices}
            busy={busy}
            onRename={onStructure}
          />
          <SaidLine said={said} label={STRUCTURE_SAYS} />
          <SaveBar said={saveSaid(save, edit)} canSave={edit.ready && !busy} onSave={onSave} />
        </div>
      ) : null}

      {/* The forms of the edit view need the full width, so the two parts then stand in one column. */}
      <div
        className={cn(
          'grid grid-cols-1 gap-x-8 gap-y-4',
          cells.length > 0 && !writing && 'md:grid-cols-2',
        )}
      >
        {/* The control that mints a key is a control of the record, so it stands inside that
            part and never between two parts. */}
        {cells.length === 0 && !writing ? null : (
          <Band name="Record">
            {/* EntityRecord stays one element at one position across a mode switch, so React
                re-renders it in place instead of tearing down and remounting every field. */}
            <EntityRecord
              {...(writing
                ? { mode: 'writing', cells, mark, onEdit, claimHref: claimOfKey }
                : { mode: 'reading', cells, mark, claimHref: claimOfKey, showKey: writerOnline })}
            />
            {writing ? <NewClaim rows={dossier.rows} busy={busy} onMint={onMint} /> : null}
          </Band>
        )}

        {/* The form that makes a relation is a control of the relations, so it stands inside
            that part and never between two parts. */}
        <Band name="Relations">
          <Relations
            relations={dossier.relations}
            subject={dossier.label}
            mark={mark}
            claimHref={claimOf}
            deleting={
              writing
                ? {
                    offered: true,
                    busy,
                    onDelete: (relationId) => {
                      onStructure({ op: 'delete_relation', targetId: relationId });
                    },
                  }
                : { offered: false }
            }
          />
          {writing ? (
            <NewRelation
              srcId={dossier.entityId}
              choices={dossier.linkChoices}
              busy={busy}
              onCreate={sendStructure}
            />
          ) : null}
        </Band>
      </div>

      {events === null ? null : <EventLane events={events} />}

      {/* A proposal is a part of the review. A site with no write service draws none. */}
      {writerOnline ? (
        <Band name="Pending proposals">
          <Pending proposals={dossier.pending} mark={mark} />
        </Band>
      ) : null}

      <Band name="Source documents">
        {/* Departure: the rail follows `activeSource` on its own, and its mount run is the
              arrival case. `arrivedAtSource` reaches it through the state above and by no other
              path: two writers of one scroll position fight each other. */}
        {/* The rail scrolls inside a box of a limited height, so a mark brings its card into view
            and the page does not move. */}
        <div className="flex max-h-[32rem] flex-col">
          <Rail
            sources={dossier.sources}
            activeSource={activeSource}
            selections={selection.count}
          />
        </div>
      </Band>
    </ReadingPage>
  );
}
