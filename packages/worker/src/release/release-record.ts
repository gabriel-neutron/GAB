import { z } from 'zod';

import { PROPOSED_LABEL } from '@gab/release/accepted';
import { isSigned } from '@gab/tools/fetch-guard';

import type { Queryable } from '../queryable.ts';
import { applyPairRule } from './event-images.ts';
import { readNatoPairs, type NatoPair } from './nato-pair.ts';

// PU1: an origin that the label does not know reads as not checked, never as a person.

const label = z
  .string()
  .nullable()
  .transform((value) => value ?? PROPOSED_LABEL);

const entityRow = z.object({
  id: z.uuid(),
  type: z.string(),
  label: z.string(),
  origin_label: label,
  sources: z.array(z.string()),
  // GeoJSON, as the read API gives it.
  geom: z.record(z.string(), z.unknown()).nullable(),
  /** The documents of the act that set the geometry, empty when the entity has no geometry. The
   * database always gives it. A row without it is a test row, and its row-level sources count. */
  geom_sources: z.array(z.string()).optional(),
  /** How a source found the place: a word of the closed list of the methods, null when the entity
   * has no geometry. A row without it is a test row, and its place is `not_stated`. */
  geom_method: z.string().nullable().optional(),
  /** Whether a public document gives the place. Null when the entity has no geometry. A row without
   * it is a test row, and its place has a public source. */
  position_source: z.enum(['public', 'not_public']).nullable().optional(),
  /** How close a place with no public source is to the real place, when the record says it. */
  position_precision: z.enum(['exact', 'approximate']).nullable().optional(),
  /** True when a document of the place is an OpenStreetMap document, also a hidden one. A row
   * without it is a test row. */
  geom_osm: z.boolean().optional(),
});

const relationRow = z.object({
  id: z.uuid(),
  type: z.string(),
  src_id: z.uuid(),
  dst_id: z.uuid(),
  valid_from: z.string().nullable(),
  valid_to: z.string().nullable(),
  origin_label: label,
  sources: z.array(z.string()),
});

const passage = z.object({
  document: z.string(),
  page: z.number().int(),
  excerpt: z.string(),
  modality: z.string(),
  transcribed: z.boolean(),
});

const claimRow = z.object({
  claim_id: z.string(),
  subject_kind: z.enum(['entity', 'relation']),
  subject_id: z.uuid(),
  attribute: z.string().nullable(),
  value: z.unknown(),
  origin_label: label,
  sources: z.array(z.string()),
  /** The act that the label and the passages come from. */
  act_id: z.uuid(),
  passages: z.array(passage),
});

const documentRow = z.object({
  id: z.string(),
  title: z.string(),
  uri: z.string().nullable(),
  retrieved_at: z.string().nullable(),
  licence: z.string().nullable(),
  /** The provider that distributed the document, or null. */
  provider: z.string().nullable(),
  /** The type of the document. A test record may leave it out, and it reads as `other`. */
  doc_type: z.string().optional(),
});

/** Stops the release when a document keeps a signed address: the address expires, and its token
 * must not go into a public file. The message names the document and never the address. */
export const refuseSignedAddresses = (
  documents: readonly { readonly id: string; readonly uri: string | null }[],
): void => {
  const signed = documents.filter((one) => one.uri !== null && isSigned(one.uri));
  if (signed.length > 0)
    throw new Error(
      `a document keeps a signed address, so the release stops: ${signed.map((one) => one.id).join(', ')}`,
    );
};

const mergeRow = z.object({
  act_id: z.uuid(),
  action: z.enum(['merge', 'undo']),
  /** The day of the decision, in UTC. */
  day: z.string(),
  absorbed_id: z.uuid(),
  survivor_id: z.uuid(),
  /** The entity that the absorbed identifier resolves to today, while the merge stands. */
  resolves_to: z.uuid().nullable(),
  origin_label: label,
});

const observationRow = z.object({
  id: z.uuid(),
  measure: z.string(),
  value: z.string(),
  unit: z.string(),
  period: z.string(),
  method: z.string(),
  publisher: z.string(),
  reporter: z.string().nullable(),
  partner: z.string().nullable(),
  product: z.string().nullable(),
  subject_id: z.uuid().nullable(),
  licence: z.string(),
  document_id: z.string(),
  page: z.number().int(),
  span_start: z.number().int(),
  span_end: z.number().int(),
});

const eventImageRow = z.object({
  event_id: z.uuid(),
  side: z.enum(['before', 'after']),
  document_id: z.string().nullable(),
  s3_key: z.string().nullable(),
  sha256: z.string().nullable(),
  scene_id: z.string().nullable(),
  scene_day: z.string().nullable(),
  cloud: z.number().nullable(),
  attribution: z.string().nullable(),
  tried: z.string().nullable(),
});

const registerSearchRow = z.object({
  entity_id: z.uuid(),
  register_case: z.enum(['not_published', 'no_record']),
  register: z.string(),
  searched_on: z.string(),
  recorded_at: z.string(),
  documents: z.array(z.string()),
});

const ownsRow = z.object({
  id: z.uuid(),
  owned_id: z.uuid(),
  owner_id: z.uuid(),
  person: z.boolean(),
  designated: z.boolean(),
  valid_from: z.string().nullable(),
  valid_to: z.string().nullable(),
});

const disclaimerRow = z.object({ disclaimer: z.string() });

const candidateCounts = z.object({
  proposed: z.number().int(),
  confirmed: z.number().int(),
  refused: z.number().int(),
});

export type ReleaseEntity = z.output<typeof entityRow>;
export type ReleaseRelation = z.output<typeof relationRow>;
export type ReleaseClaim = z.output<typeof claimRow>;
export type ReleaseDocument = z.output<typeof documentRow>;
export type ReleaseMerge = z.output<typeof mergeRow>;
export type ReleaseObservation = z.output<typeof observationRow>;
export type ReleaseEventImage = z.output<typeof eventImageRow>;
export type ReleaseRegisterSearch = z.output<typeof registerSearchRow>;
/** A current ownership relation of the record that the release does not hold: the owned party, and
 * the class of the owner. It holds nothing more of the owner. */
export interface HiddenOwner {
  readonly owned_id: string;
  readonly owner_class: 'natural_person_with_no_designation' | 'other_party_not_public';
}
export type NameCandidateCounts = z.output<typeof candidateCounts>;

/** What a release publishes: the public part of the record, as the release functions of the
 * database give it, each list in the order of its identifiers. */
export interface ReleaseRecord {
  readonly entities: readonly ReleaseEntity[];
  readonly relations: readonly ReleaseRelation[];
  readonly claims: readonly ReleaseClaim[];
  /** Each merge and each undo, in the order of the decisions. */
  readonly merges: readonly ReleaseMerge[];
  /** Each public document that a row of the release cites, by its identifier. */
  readonly documents: ReadonlyMap<string, ReleaseDocument>;
  /** Each figure of the newest edition for its key, with an open licence. A test record may leave
   * it out, and it holds no figure then. */
  readonly observations?: readonly ReleaseObservation[];
  /** Each side of a public event that has an image or a miss, in the order of the event and the
   * side. A side whose image is no longer stored is left out. A test record may leave it out. */
  readonly eventImages?: readonly ReleaseEventImage[];
  /** Each search of a register for the owner of a party of the release that is no natural person
   * and that ends an ownership chain. A test record may leave it out. */
  readonly registerSearches?: readonly ReleaseRegisterSearch[];
  /** Each ownership relation of the record, current on the day of the release, that points to a
   * party of the release and that the release does not hold. A test record may leave it
   * out. */
  readonly hiddenOwners?: readonly HiddenOwner[];
  /** The number of merge candidates across a Latin and a Cyrillic spelling in each state. */
  readonly nameCandidates: NameCandidateCounts;
  /** The disclaimer of the dataset, in Markdown, with its two contact links still to fill. */
  readonly disclaimer: string;
  /** The NATO pair of each claim that has one, by the identifier of the claim, when the release
   * shows the pair. Null when it does not, so no file can hold a letter or a digit. */
  readonly natoPairs: ReadonlyMap<string, NatoPair> | null;
}

const rowsOf = async <T extends z.ZodType>(
  db: Queryable,
  shape: T,
  text: string,
  values?: unknown[],
) => z.array(shape).parse((await db.query(text, values)).rows);

/** Reads the public part of the record. The release functions apply the public rules, so this
 * read cannot show what the public read hides. The NATO pair of each claim is read only when
 * `natoPair` is true. `cited` names the documents that a file of the release cites outside the
 * record, such as the volume table. `on` is the day of the release: with it, the read also gives
 * the searches of a register and the hidden owners that the ownership test of the report counts.
 * The caller gives one snapshot for the reads. */
export const readReleaseRecord = async (
  db: Queryable,
  {
    natoPair,
    cited: alsoCited = new Set(),
    on,
  }: { readonly natoPair: boolean; readonly cited?: ReadonlySet<string>; readonly on?: string },
): Promise<ReleaseRecord> => {
  const entities = await rowsOf(
    db,
    entityRow,
    'SELECT id, type, label, origin_label, sources, geom, geom_sources, geom_method, position_source, position_precision, geom_osm FROM public.release_entities() ORDER BY id',
  );
  const relations = await rowsOf(
    db,
    relationRow,
    `SELECT id, type, src_id, dst_id, valid_from::text AS valid_from, valid_to::text AS valid_to,
            origin_label, sources
       FROM public.release_relations() ORDER BY id`,
  );
  const claims = await rowsOf(
    db,
    claimRow,
    `SELECT claim_id, subject_kind, subject_id, attribute, value, origin_label, sources, act_id,
            passages
       FROM public.release_claims() ORDER BY claim_id`,
  );
  const merges = await rowsOf(
    db,
    mergeRow,
    `SELECT act_id, action, to_char(decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
            absorbed_id, survivor_id, resolves_to, origin_label
       FROM public.release_merges() ORDER BY decided_at, act_id`,
  );
  const documents = await rowsOf(
    db,
    documentRow,
    `SELECT id, title, uri, retrieved_at::text AS retrieved_at, licence, provider, doc_type
       FROM public.release_documents() ORDER BY id`,
  );
  refuseSignedAddresses(documents);
  // A figure of the release names its document, so the document is public (PU1).
  const observed = await rowsOf(
    db,
    observationRow,
    `SELECT id, measure, value::text AS value, unit, period, method, publisher, reporter, partner,
            product, subject_id, licence, document_id, page, span_start, span_end
       FROM public.release_observations() ORDER BY measure, period, reporter, id`,
  );
  // A figure whose document is not a public document of the release is left out.
  const publicIds = new Set(documents.map((one) => one.id));
  const observations = observed.filter((one) => publicIds.has(one.document_id));
  // The release reads only this link, and never matches an image to a strike by box or day.
  const events = new Set(entities.filter((one) => one.type === 'event').map((one) => one.id));
  // The rule of a pair: a strike that fails it keeps its status and no image.
  const eventImages = applyPairRule(
    (
      await rowsOf(
        db,
        eventImageRow,
        `SELECT i.event_id, i.side, i.document_id, d.s3_key, d.sha256, i.scene_id,
              i.scene_day::text AS scene_day, round(i.cloud::numeric, 3)::float8 AS cloud, i.attribution, i.tried
         FROM public.event_image i LEFT JOIN public.documents d ON d.id = i.document_id
        ORDER BY i.event_id, i.side DESC`,
      )
    ).filter((one) => events.has(one.event_id) && (one.document_id !== null || one.tried !== null)),
    claims,
  );
  const [said] = await rowsOf(
    db,
    disclaimerRow,
    'SELECT public.release_disclaimer() AS disclaimer',
  );
  if (said === undefined) throw new Error('the database gave no disclaimer');
  const [nameCandidates] = await rowsOf(
    db,
    candidateCounts,
    'SELECT proposed, confirmed, refused FROM public.name_candidate_counts()',
  );
  if (nameCandidates === undefined) throw new Error('the database gave no candidate counts');
  // What the ownership test of the report reads beside the relations. A merge moves a search to
  // the survivor. A natural person is never the subject of a row.
  const typeOf = new Map(entities.map((one) => [one.id, one.type]));
  const registerSearches =
    on === undefined
      ? []
      : (
          await rowsOf(
            db,
            registerSearchRow,
            `SELECT coalesce(a.survivor_id, s.entity_id) AS entity_id, s.register_case, s.register,
                    s.searched_on::text AS searched_on,
                    to_char(s.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at,
                    s.documents::text[] AS documents
               FROM api.search_record s
               LEFT JOIN api.entity_alias a ON a.absorbed_id = s.entity_id
              WHERE s.item = 'parent' AND s.register_case IS NOT NULL
                AND s.searched_on <= $1::date
              ORDER BY s.created_at, s.id`,
            [on],
          )
        ).filter((one) => (typeOf.get(one.entity_id) ?? 'person') !== 'person');
  // The release holds a relation only when it holds its two ends and one public document of it.
  // The class of the owner is all that leaves: no identifier, no share and no document.
  const held = new Set(relations.map((one) => one.id));
  const hiddenOwners =
    on === undefined
      ? []
      : (
          await rowsOf(
            db,
            ownsRow,
            `SELECT r.id, r.dst_id AS owned_id, r.src_id AS owner_id, e.type = 'person' AS person,
                    EXISTS (SELECT 1 FROM api.relation d
                             WHERE d.type = 'designated_by' AND d.src_kind = 'entity'
                               AND d.src_id = r.src_id
                               AND coalesce(d.attrs -> 'designation_status' ->> 'v', 'in_force')
                                   = 'in_force'
                               AND (d.valid_from IS NULL OR d.valid_from <= $1::date)
                               AND (d.valid_to IS NULL OR d.valid_to >= $1::date)) AS designated,
                    r.valid_from::text AS valid_from, r.valid_to::text AS valid_to
               FROM api.relation r JOIN api.entity e ON e.id = r.src_id
              WHERE r.type = 'owns' AND r.src_kind = 'entity' AND r.dst_kind = 'entity'
              ORDER BY r.dst_id, r.id`,
            [on],
          )
        )
          .filter(
            (one) =>
              !held.has(one.id) &&
              typeOf.has(one.owned_id) &&
              (one.valid_from === null || one.valid_from <= on) &&
              (one.valid_to === null || one.valid_to >= on),
          )
          .map((one): HiddenOwner => ({
            owned_id: one.owned_id,
            owner_class:
              one.person && !one.designated && !typeOf.has(one.owner_id)
                ? 'natural_person_with_no_designation'
                : 'other_party_not_public',
          }))
          // The order of the rows gives no order of the relations of the record.
          .sort((a, b) =>
            `${a.owned_id} ${a.owner_class}`.localeCompare(`${b.owned_id} ${b.owner_class}`),
          );
  // PU1: a release names a document only when a row of the release cites it, so a document that
  // only a hidden row cites does not show what that row was about.
  const cited = new Set([
    ...registerSearches.flatMap((one) => one.documents),
    ...[...entities, ...relations, ...claims].flatMap((one) => one.sources),
    ...entities.flatMap((one) => one.geom_sources ?? []),
    ...claims.flatMap((one) => one.passages.map((passage) => passage.document)),
    ...observations.map((one) => one.document_id),
    ...alsoCited,
  ]);
  return {
    entities,
    relations,
    claims,
    merges,
    observations,
    eventImages,
    registerSearches,
    hiddenOwners,
    nameCandidates,
    documents: new Map(documents.filter((one) => cited.has(one.id)).map((one) => [one.id, one])),
    disclaimer: said.disclaimer,
    natoPairs: natoPair ? await readNatoPairs(db, claims) : null,
  };
};
