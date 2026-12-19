// The corpus, read once and held. A caller awaits `loadCorpus`; a caller that has changed the
// record calls `refreshCorpus`, which is the one way a later state reaches a surface.

import { claimShardOf } from '@gab/release/claim-shards';

import { forgetDecidedActs } from './decided-acts';
import { readRows } from './http';
import { forgetProviders } from './providers';
import { toDomain } from './map';
import { readOnce } from './once';
import { row as rowOf } from './rows';
import type { Corpus, Entity } from './model';
import { forgetReadMode, readFrom, readMode } from './read-mode';
import { setReadAt } from './read-time';
import {
  corpusFromRelease,
  entityCorpusOf,
  graphCorpusOf,
  mapCorpusOf,
  selectionEntitiesOf,
} from './release-corpus';
import {
  forgetRelease,
  loadClaimShard,
  loadMapClaims,
  loadRelease,
  loadReleaseAbout,
  loadReleaseEntities,
  loadReleaseGeojson,
  loadReleaseRelations,
} from './release-record';
import { forgetVocabulary, loadRelationTypes } from './vocabulary';

// Only the pending acts are read. Every surface of the corpus filters on that status, and the
// history of the review reads the decided acts on its own.
async function readFromService(): Promise<Corpus> {
  const [documents, entities, relations, proposals, positions, relationTypes] = await Promise.all([
    readRows('document'),
    readRows('entity'),
    readRows('relation'),
    readRows('proposal', { status: 'pending' }),
    // A fifth read and not a column of `entity`: the point it carries is walked and not stored.
    // It is as long as the entity list, and the two carry the same exemption from a row cap.
    readRows('full_map'),
    // The words of a relation type travel with the corpus, because every surface that words a
    // relation reads the corpus. The list is held once, and a refresh of the record reuses it.
    loadRelationTypes(),
  ]);

  return {
    documents: documents.map((row) => toDomain.document(row)),
    entities: entities.map((row) => toDomain.entity(row)),
    relations: relations.map((row) => toDomain.relation(row)),
    proposals: proposals.map((row) => toDomain.proposal(row)),
    positions: positions.map((row) => toDomain.mapPosition(row)),
    relationTypes,
  };
}

// The service does not answer: the files of the release give the same shapes. The release has no
// pending act, because the review is a part that writes, and it is hidden.
let generation = 0;

async function readFromRelease(): Promise<Corpus> {
  const [release, relationTypes] = await Promise.all([loadRelease(), loadRelationTypes()]);
  return corpusFromRelease(release, relationTypes);
}

async function readMapFromRelease(): Promise<Corpus> {
  return mapCorpusOf(
    ...(await Promise.all([
      loadReleaseEntities(),
      loadReleaseRelations(),
      loadReleaseGeojson(),
      loadMapClaims(),
      loadRelationTypes(),
    ])),
  );
}

async function readGraphFromRelease(): Promise<Corpus> {
  const relations = loadReleaseRelations();
  const relationTypes = loadRelationTypes();
  // The read of the entities reads the manifest, so it states an absent release first. The two
  // other reads still run beside it, and their fault then is not the one that is reported.
  relations.catch(() => undefined);
  relationTypes.catch(() => undefined);
  const entities = await loadReleaseEntities();
  return graphCorpusOf(entities, await relations, await relationTypes);
}

const graphEntity = rowOf.entity.pick({ id: true, type: true, label: true });
const graphRelation = rowOf.relation.pick({
  id: true,
  type: true,
  src_kind: true,
  src_id: true,
  dst_kind: true,
  dst_id: true,
});

// The graph reads the columns that it draws. A whole row of an entity carries its attributes and
// its sources, and a slow read of them must not hold the canvas.
async function readGraphFromService(): Promise<Corpus> {
  const [entities, relations, proposals, relationTypes] = await Promise.all([
    readRows('entity', {}, Object.keys(graphEntity.shape)),
    readRows('relation', {}, Object.keys(graphRelation.shape)),
    readRows('proposal', { status: 'pending' }),
    loadRelationTypes(),
  ]);
  const graph = graphCorpusOf(
    entities.map((row) => ({ ...graphEntity.parse(row), documentIds: [] })),
    relations
      .map((row) => graphRelation.parse(row))
      // A relation that ends on a relation has no line on the graph.
      .filter((one) => one.src_kind === 'entity' && one.dst_kind === 'entity')
      .map((one) => ({ id: one.id, type: one.type, fromId: one.src_id, toId: one.dst_id })),
    relationTypes,
  );
  return { ...graph, proposals: proposals.map((row) => toDomain.proposal(row)) };
}

const heldRead = (service: () => Promise<Corpus>, release: () => Promise<Corpus>) =>
  readOnce(async () => {
    const own = generation;
    const read = await readFrom(service, release);
    // A read that ends after a forget is not the record on the screen.
    if (own === generation) setReadAt(new Date());
    return read;
  });

// The map and the pages of the service read the same whole corpus, so they share one read.
const serviceMemory = readOnce(readFromService);
const memory = heldRead(serviceMemory.load, readFromRelease);
const mapMemory = heldRead(serviceMemory.load, readMapFromRelease);
const graphMemory = heldRead(readGraphFromService, readGraphFromRelease);

export const loadCorpus = memory.load;

/** The corpus that the map draws. With the release, an entity holds only the attributes that the
 * canvas reads, so the map does not wait for the claims file. A panel reads `loadEntityCorpus`. */
export const loadMapCorpus = mapMemory.load;

/** The corpus of the page of one entity. With the release, it holds each entity, relation and
 * place, and the claims of this entity only. */
export async function loadPageCorpus(entityId: string): Promise<Corpus> {
  const own = generation;
  const read = await readFrom(serviceMemory.load, async () => {
    const [release, relationTypes] = await Promise.all([
      loadReleaseAbout(entityId),
      loadRelationTypes(),
    ]);
    return corpusFromRelease(release, relationTypes);
  });
  if (own === generation) setReadAt(new Date());
  return read;
}

/** The corpus that the graph draws: the entities, the relations and the pending acts, with no
 * attribute, source or document. The graph does not wait for the claims file of a release or for
 * the whole rows of the service. */
export const loadGraphCorpus = graphMemory.load;

/** The corpus that the panel of one entity reads. With the release, it holds the entity, its
 * relations and the entities at their far ends, from one shard of the claims, so a selection
 * does not wait for the whole claims file. With the service, it is the whole corpus. The read of
 * the graph sets the mode when no read did, because it does not read the claims file. */
export async function loadEntityCorpus(entityId: string): Promise<Corpus> {
  if (readMode() === null) await loadGraphCorpus();
  if (readMode() !== 'release') return loadCorpus();
  const [entities, relations, places, shard, relationTypes] = await Promise.all([
    loadReleaseEntities(),
    loadReleaseRelations(),
    loadReleaseGeojson(),
    loadClaimShard(entityId),
    loadRelationTypes(),
  ]);
  return entityCorpusOf(entityId, entities, relations, places, shard, relationTypes);
}

// The origin of the numbers: a shard of the release of 2026-11-30 has a median of 51 kB, so 256 shards are near the size of the
// whole claims file, and a browser opens six connections to one host.
const MOST_SHARDS = 256;
const AT_ONCE = 6;

/** The entities in `ids` with their attributes. With the release, it reads only the claim shards
 * that hold them, and calls `onProgress` after each shard. A selection that touches more shards
 * reads the whole corpus, and `onProgress` gets no call. */
export async function loadSelectedEntities(
  ids: ReadonlySet<string>,
  onProgress: (done: number, total: number) => void,
): Promise<readonly Entity[]> {
  const byShard = new Map<string, string>();
  for (const id of ids) byShard.set(claimShardOf(id), id);
  if (readMode() !== 'release' || byShard.size > MOST_SHARDS)
    return (await loadCorpus()).entities.filter((one) => ids.has(one.id));
  const [entities, relations, relationTypes] = await Promise.all([
    loadReleaseEntities(),
    loadReleaseRelations(),
    loadRelationTypes(),
  ]);
  const queue = [...byShard.values()];
  const rows: Readonly<Record<string, string>>[] = [];
  let done = 0;
  // A failed shard stops the other readers, so no progress follows the fault.
  let failed = false;
  onProgress(done, queue.length);
  const next = async (): Promise<void> => {
    for (let id = queue.pop(); id !== undefined && !failed; id = queue.pop()) {
      try {
        for (const row of await loadClaimShard(id)) rows.push(row);
      } catch (cause) {
        failed = true;
        throw cause;
      }
      done += 1;
      onProgress(done, byShard.size);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  return selectionEntitiesOf(ids, entities, relations, rows, relationTypes);
}

/** Forget each held answer, the decided acts too. A write that shows no corpus calls it alone,
 * so the next surface that opens reads the record again. */
export function forgetCorpus(): void {
  serviceMemory.forget();
  memory.forget();
  mapMemory.forget();
  graphMemory.forget();
  forgetDecidedActs();
  // A retry asks the service again. The words of the vocabulary stay when the service gave them.
  if (readMode() === 'release') {
    forgetVocabulary();
    forgetProviders();
  }
  forgetReadMode();
  forgetRelease();
  generation += 1;
}

/** Forget each held answer, then run the loaders again through `reload`. The order is the whole
 * function: a loader that ran first would take the answer that is held, and each surface would
 * draw the record of the read before it. */
export async function refreshCorpus(reload: () => Promise<void>): Promise<void> {
  forgetCorpus();
  await reload();
}
