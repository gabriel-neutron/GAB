// The record of a release as the corpus. The files become the rows that the read service gives,
// and the rows pass through the same `toDomain` as the rows of the service. So a surface reads
// one shape, and it cannot tell the two sources apart (ADR 0028).

import {
  claimsOf,
  dayClaimsOf,
  type SiteClaim,
  type SiteDocument,
  type SiteRelation,
  type SiteRelease,
} from '@gab/release/site-release';
import { z } from 'zod';

import { toDomain } from './map';
import type { Corpus, RelationTypeVocabulary } from './model';
import type { ReleaseEntity } from './release-files';

type Cited = Extract<SiteClaim, { kind: 'attribute' }>;

interface Held {
  v: unknown;
  src: string[];
}

// A release writes a value as it is when it is text, and as JSON otherwise. A number is taken
// back only when it prints as it was written, so "1.50" and "007" stay text.
const listOfScalars = z.union([z.array(z.string()), z.array(z.number())]);

function valueOf(text: string): unknown {
  if (text === 'true') return true;
  if (text === 'false') return false;
  const number = Number(text);
  if (text !== '' && Number.isFinite(number) && String(number) === text) return number;
  if (!text.startsWith('[')) return text;
  try {
    const list = listOfScalars.safeParse(JSON.parse(text));
    return list.success ? list.data : text;
  } catch {
    return text;
  }
}

const attributesOf = (claims: readonly Cited[]): Record<string, Held> => {
  const attrs: Record<string, Held> = {};
  for (const claim of claims) {
    const src = claim.sources.map((one) => one.documentId).filter((id) => id !== '');
    // The record refuses an attribute with no source, so a claim with none is not a row of it.
    if (src.length > 0) attrs[claim.attribute] = { v: valueOf(claim.value), src };
  }
  return attrs;
};

const geojson = z.object({
  features: z.array(
    z.object({
      geometry: z.record(z.string(), z.unknown()).nullable(),
      properties: z.looseObject({
        id: z.string(),
        // A release before these columns has neither.
        position_source: z.string().optional(),
        position_precision: z.string().optional(),
      }),
    }),
  ),
});

const DAY_ATTRIBUTES: ReadonlySet<string> = new Set(['valid_from', 'valid_to']);

const unique = (list: readonly string[]): string[] => [...new Set(list)];

/** Departure: the release gives a position to the entities that have one, and it gives no
 * borrowed position. It gives a precision word only for a point whose source is not public. */
export function corpusFromRelease(
  release: Pick<SiteRelease, 'relations' | 'claims' | 'claimById' | 'geojson'> & {
    readonly entities: readonly ReleaseEntity[];
    /** Absent where only a shard of the claims is read. */
    readonly documents?: readonly SiteDocument[];
  },
  relationTypes: RelationTypeVocabulary,
): Corpus {
  const features = geojson.parse(JSON.parse(release.geojson)).features;
  const geometryOf = new Map(features.map((one) => [one.properties.id, one]));

  const attributeClaims = release.claims.filter((one): one is Cited => one.kind === 'attribute');
  const entityClaims = new Map<string, Cited[]>();
  const relationClaims = new Map<string, Cited[]>();
  for (const claim of attributeClaims) {
    const into = claim.subjectKind === 'entity' ? entityClaims : relationClaims;
    if (claim.subjectKind === 'relation' && DAY_ATTRIBUTES.has(claim.attribute)) continue;
    const held = into.get(claim.subjectId);
    if (held === undefined) into.set(claim.subjectId, [claim]);
    else held.push(claim);
  }

  const documents = new Map<string, unknown>();
  for (const source of [
    ...release.claims.flatMap((claim) => claim.sources),
    ...(release.documents ?? []),
  ])
    if (source.documentId !== '' && !documents.has(source.documentId))
      documents.set(source.documentId, {
        id: source.documentId,
        kind: source.address === null ? 'manual' : 'url',
        title: source.title,
        uri: source.address,
        archive_uri: null,
        sha256: null,
        retrieved_at: source.readOn,
        doc_type: source.docType,
      });

  const cited = (claims: readonly Cited[]): string[] =>
    unique(claims.flatMap((one) => one.sources.map((source) => source.documentId))).filter(
      (id) => id !== '',
    );

  const entityRows = release.entities.map((one) => {
    const claims = entityClaims.get(one.id) ?? [];
    const placed = geometryOf.get(one.id);
    return {
      id: one.id,
      type: one.type,
      proposed_type: null,
      label: one.label,
      geom: placed?.geometry ?? null,
      attrs: attributesOf(claims),
      // The documents of the row of the entity come first. A document that the release
      // does not describe has no title, so it is not a source that the page can show.
      sources: unique([...one.documentIds.filter((id) => documents.has(id)), ...cited(claims)]),
      promoted_from: '',
    };
  });

  const relationRows = release.relations.map((one) => {
    const claim = release.claimById.get(one.id);
    return {
      id: one.id,
      type: one.type,
      proposed_type: null,
      src_kind: 'entity',
      src_id: one.fromId,
      dst_kind: 'entity',
      dst_id: one.toId,
      valid_from: one.validFrom,
      valid_to: one.validTo,
      attrs: attributesOf(relationClaims.get(one.id) ?? []),
      sources: unique((claim?.sources ?? []).map((source) => source.documentId)).filter(
        (id) => id !== '',
      ),
      promoted_from: '',
    };
  });

  return {
    documents: [...documents.values()].map((row) => toDomain.document(row)),
    entities: entityRows.map((row) => toDomain.entity(row)),
    relations: relationRows.map((row) => toDomain.relation(row)),
    proposals: [],
    positions: release.entities.map((one) => {
      const placed = geometryOf.get(one.id);
      const precision = placed?.properties.position_precision ?? '';
      return {
        ...toDomain.mapPosition({
          id: one.id,
          type: one.type,
          geom: placed?.geometry ?? null,
          position_precision: precision === '' ? null : precision,
          parent_id: null,
        }),
        sourcePublic: placed?.properties.position_source !== 'not_public',
      };
    }),
    relationTypes,
  };
}

/** The corpus that the graph draws, from the rows of entities.csv and relations.csv, or the same
 * columns of the service. Departure: it holds no attribute, no source, no document and no date,
 * because the canvas reads none of them, and the claims file that gives them is the largest file
 * of the release. A panel reads the whole corpus. */
export function graphCorpusOf(
  entities: readonly ReleaseEntity[],
  relations: readonly Pick<SiteRelation, 'id' | 'type' | 'fromId' | 'toId'>[],
  relationTypes: RelationTypeVocabulary,
): Corpus {
  return {
    documents: [],
    entities: entities.map((one) =>
      toDomain.entity({
        id: one.id,
        type: one.type,
        proposed_type: null,
        label: one.label,
        geom: null,
        attrs: {},
        sources: [],
        promoted_from: '',
      }),
    ),
    relations: relations.map((one) =>
      toDomain.relation({
        id: one.id,
        type: one.type,
        proposed_type: null,
        src_kind: 'entity',
        src_id: one.fromId,
        dst_kind: 'entity',
        dst_id: one.toId,
        valid_from: null,
        valid_to: null,
        attrs: {},
        sources: [],
        promoted_from: '',
      }),
    ),
    proposals: [],
    positions: [],
    relationTypes,
  };
}

/** The corpus that the map draws: each entity, relation and place, with only the attributes that
 * the canvas reads (`MAP_CLAIMS`). A panel reads the corpus of its entity. */
export function mapCorpusOf(
  entities: readonly ReleaseEntity[],
  relations: readonly SiteRelation[],
  geojsonText: string,
  rows: readonly Readonly<Record<string, string>>[],
  relationTypes: RelationTypeVocabulary,
): Corpus {
  return corpusFromRelease(
    {
      entities,
      relations,
      claims: claimsOf(rows, new Map(), false),
      claimById: new Map(),
      geojson: geojsonText,
    },
    relationTypes,
  );
}

/** The corpus of one entity: the entity, each relation that starts or ends at it, the entity at
 * the far end of each, and the claims and the documents of these, from the rows of the shard of
 * claims.csv that holds the entity (`claimShardOf`). A panel reads one entity, and the shard is a small part
 * of the claims file. */
export function entityCorpusOf(
  entityId: string,
  entities: readonly ReleaseEntity[],
  relations: readonly SiteRelation[],
  geojsonText: string,
  rows: readonly Readonly<Record<string, string>>[],
  relationTypes: RelationTypeVocabulary,
): Corpus {
  const dayClaims = dayClaimsOf(rows);
  const touching = relations
    .filter((one) => one.fromId === entityId || one.toId === entityId)
    .map((one) => ({
      ...one,
      validFrom: one.validFrom ?? dayClaims.get(`${one.id}/valid_from`) ?? null,
      validTo: one.validTo ?? dayClaims.get(`${one.id}/valid_to`) ?? null,
    }));
  // The shard holds claims of other entities too. They give only documents to this corpus,
  // because its rows are the rows of this entity and of its relations. The corpus carries no NATO
  // pair, so the pair is not read.
  const claims = claimsOf(rows, new Map(relations.map((one) => [one.id, one])), false);
  const ends = new Set([entityId, ...touching.flatMap((one) => [one.fromId, one.toId])]);
  return corpusFromRelease(
    {
      entities: entities.filter((one) => ends.has(one.id)),
      relations: touching,
      claims,
      claimById: new Map(claims.map((one) => [one.id, one])),
      geojson: geojsonText,
    },
    relationTypes,
  );
}

/** The entities in `ids`, each with its attributes and its documents, from the rows of the claim
 * shards that hold them. A download of a selection reads these shards and not the whole claims
 * file. */
export function selectionEntitiesOf(
  ids: ReadonlySet<string>,
  entities: readonly ReleaseEntity[],
  relations: readonly SiteRelation[],
  rows: readonly Readonly<Record<string, string>>[],
  relationTypes: RelationTypeVocabulary,
): Corpus['entities'] {
  const claims = claimsOf(rows, new Map(relations.map((one) => [one.id, one])), false);
  return corpusFromRelease(
    {
      entities: entities.filter((one) => ids.has(one.id)),
      relations: [],
      claims,
      claimById: new Map(claims.map((one) => [one.id, one])),
      geojson: '{"features":[]}',
    },
    relationTypes,
  ).entities;
}
