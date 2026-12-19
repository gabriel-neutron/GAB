// The shapes of the record, in domain words. Every surface reads these and never a wire row. A
// closed set of words is the set that the row of its view allows, so each one is stated once.

import type { z } from 'zod';

import type { row } from './rows';

export type DocId = string;

export type AttributeValue = string | number | boolean | readonly string[] | readonly number[];

/** M7: one value and the documents that hold it up, in one shape. */
export interface Attribute {
  readonly v: AttributeValue;
  readonly src: readonly DocId[];
}

export type Attributes = Readonly<Record<string, Attribute>>;

/** What `entity_type` states about one type. A canvas takes the hue from here, and it never
 * takes one from a position in a list. */
export interface EntityTypeDeclaration {
  readonly key: string;
  readonly label: string;
  /** Two hues and not one: one hex value fails one of the two pages. A map takes the dark hue on
   * both themes, because its ground is imagery. */
  readonly colourLight: string;
  readonly colourDark: string;
  /** Out of service: the rows that carry the word keep it, and no new row takes it. */
  readonly retired: boolean;
}

/** Every entity type the database declares, retired ones included: a promoted row still carries
 * that word. It is read beside the corpus, and never written by hand. */
export type TypeVocabulary = readonly EntityTypeDeclaration[];

/** What `relation_type` states about one type. A relation is stored in one direction only, so a
 * page reads it from its source in `label` and from its far end in `inverseLabel`. */
export interface RelationTypeDeclaration {
  readonly key: string;
  readonly label: string;
  readonly inverseLabel: string;
  /** M6: whether a relation of this type may carry `validFrom` and `validTo`. */
  readonly takesInterval: boolean;
  /** Out of service: the rows that carry the word keep it, and no new row takes it. */
  readonly retired: boolean;
}

/** Every relation type the database declares, retired ones included: a promoted row still
 * carries that word. */
export type RelationTypeVocabulary = readonly RelationTypeDeclaration[];

export type DocumentKind = z.output<typeof row.document>['kind'];

export type DocumentType = z.output<typeof row.document>['doc_type'];

export interface DocumentRow {
  readonly id: DocId;
  readonly kind: DocumentKind;
  readonly docType: DocumentType;
  readonly title: string;
  readonly uri: string | null;
  readonly archiveUri: string | null;
  readonly sha256: string | null;
  readonly retrievedAt: string | null;
}

/** A provider that distributes the bytes of a document, and the licence it gives them. */
export interface DocumentProvider {
  readonly id: string;
  readonly name: string;
  readonly licence: string;
}

/** A point, in WGS 84. The column holds any geometry; a mark needs a point. */
export interface Point {
  readonly lon: number;
  readonly lat: number;
}

/** A closed ring of positions, longitude first. */
export type Ring = readonly (readonly [number, number])[];

/** The area of a `Polygon` or a `MultiPolygon`: one list of rings for each polygon, the outer ring
 * first and each hole after it. A `Polygon` is a list of one. */
export type Area = readonly (readonly Ring[])[];

/** The route of a `LineString` or a `MultiLineString`: one list of positions for each path. */
export type Route = readonly Ring[];

/** Where the graph draws one entity. It is derived from the record, and no source holds it up. */
export interface EntityPosition {
  readonly x: number;
  readonly y: number;
}

/** One entity, and the position the last layout run gave it. A run that did not place it leaves
 * `position` null, and the surface then places that entity itself. */
export interface EntityPlacement {
  readonly entityId: string;
  readonly position: EntityPosition | null;
}

/** Where the map draws one entity: its own point, or the point of the nearest ancestor through
 * `subordinate_to` when it states `position_precision` as `inherited`. T4 puts that walk in SQL,
 * so no surface repeats it. */
export interface MapPosition {
  readonly entityId: string;
  /** Null for an entity nobody located and whose ancestors carry no point either. A row arrives
   * for EVERY entity, and not for the drawn ones alone. */
  readonly point: Point | null;
  /** The shape of an entity that is located by an area, and null for every other entity. `point`
   * then lies inside it, so a surface that draws a mark reads `point` and need not read this. A
   * borrowed position is a point, so `area` and `parentId` are never both set. */
  readonly area: Area | null;
  /** The route of an entity that a line locates (a pipeline segment), and null for every other
   * entity. `point` then lies on it, so a surface that draws a mark reads `point`. */
  readonly route: Route | null;
  /** The word the analyst wrote about the position: `exact`, `approximate` or `inherited`. It
   * may be ABSENT, and an absence is never a measured position. No surface may supply a default
   * word here: a row that states nothing must draw and read as the cautious state. */
  readonly precision: string | null;
  /** False when a release gives the point and names no public document for it. Absent when the read
   * does not say. */
  readonly sourcePublic?: boolean;
  /** The ancestor the point was taken from. It is null when the entity stands at its own point,
   * so a surface never states an origin that the point never had. */
  readonly parentId: string | null;
}

export interface Entity {
  readonly id: string;
  readonly type: string;
  /** The extracted word, kept when it was not a live type. The row then stands as `unknown`. */
  readonly proposedType: string | null;
  readonly label: string;
  readonly attrs: Attributes;
  /** S2 at row level: the list on the thing, and not on one value. */
  readonly sources: readonly DocId[];
  /** A geometry that is not a point reaches no surface, so it arrives here as `null`. */
  readonly geom: Point | null;
  readonly promotedFrom: string;
}

/** M4: a relation may point at a relation. Nothing writes that today and nothing prevents it. */
export type EndpointKind = z.output<typeof row.relation>['src_kind'];

export interface Relation {
  readonly id: string;
  readonly type: string;
  /** The extracted word, kept when it was not a live type. The row then stands as `unknown`. */
  readonly proposedType: string | null;
  readonly srcKind: EndpointKind;
  readonly srcId: string;
  readonly dstKind: EndpointKind;
  readonly dstId: string;
  readonly attrs: Attributes;
  readonly sources: readonly DocId[];
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly promotedFrom: string;
}

export type ProposalOp = z.output<typeof row.proposal>['op'];

/** Departure: a shape that is not a point keeps only its GeoJSON type, because a card prints no
 * positions of a line or an area. */
export type ProposedGeometry =
  | { readonly kind: 'point'; readonly point: Point }
  | { readonly kind: 'shape'; readonly shape: string };

/** The act carries no kind of its own, so the operation states it. The keys inside keep the
 * spelling the act wrote, because the shape of a payload is an open question. */
export type ProposalPayload =
  | {
      readonly kind: 'entity';
      readonly type: string;
      readonly label: string;
      readonly geom: ProposedGeometry | null;
      readonly attrs: Attributes;
    }
  | { readonly kind: 'attrs'; readonly attrs: Attributes }
  /** The end date of an open relation, and no other value. */
  | { readonly kind: 'close'; readonly valid_to: string }
  /** The start date of a relation that has none, and no other value. */
  | { readonly kind: 'start'; readonly valid_from: string }
  /** One more source for a relation of the record, and no other value. */
  | { readonly kind: 'source' }
  /** The type of a relation, changed from designated_by to restricted_by, and no other value. */
  | { readonly kind: 'retype'; readonly type: string }
  | { readonly kind: 'columns'; readonly label: string | null; readonly type: string | null }
  | {
      readonly kind: 'relation';
      readonly type: string;
      readonly src_kind: EndpointKind;
      readonly src_id: string;
      readonly dst_kind: EndpointKind;
      readonly dst_id: string;
      readonly valid_from: string | null;
      readonly valid_to: string | null;
      readonly attrs: Attributes;
    }
  | {
      readonly kind: 'merge';
      readonly keep_id: string | null;
      readonly merge_ids: readonly string[];
    }
  | { readonly kind: 'delete'; readonly reason: string | null }
  | { readonly kind: 'mapping'; readonly table: string | null }
  /** A figure that one page states (ADR 0031), in one line: measure, value and unit, period,
   * reporter and partner, method, publisher, and subject. */
  | { readonly kind: 'figure'; readonly line: string };

/** What the act replaced. An update copies the keys it named, because the live row still holds
 * every other one. A deletion copies the whole row it destroyed, an act on the name or the type
 * copies the columns it replaced, and an end date copies the end and the documents of the row.
 * None of those three is attributes. */
export type PriorValue =
  | { readonly kind: 'attrs'; readonly attrs: Attributes }
  | { readonly kind: 'row'; readonly row: Readonly<Record<string, unknown>> };

export type ProposalStatus = z.output<typeof row.proposal>['status'];

/** A trigger stamps this from `session_user`. The caller cannot state it. */
export type AuthorRole = z.output<typeof row.proposal>['author_role'];

/** Who proposed an act: the extractor, the research AI, the v1 import or the operator. The
 * record derives it from the role and the party that the act names. */
export type Proposer = z.output<typeof row.proposal>['proposer'];

/** How an act was decided: one unit, one relation of a unit, a group action, or a named rule. An
 * older decision, and an act that the operator signed, have none. */
export type DecisionMode = NonNullable<z.output<typeof row.proposal>['decided_as']>;

export interface Proposal {
  readonly id: string;
  readonly op: ProposalOp;
  readonly targetKind: EndpointKind | null;
  readonly targetId: string | null;
  readonly payload: ProposalPayload;
  readonly src: readonly DocId[];
  /** The other elements the act touches: the two ends of a relation, the entities a merge
   * absorbs. It is the way to find an act that names an element the payload does not carry. */
  readonly names: readonly string[];
  /** What the act replaced, so a surface draws a before beside an after. A creation and a merge
   * replace nothing, and an act that stated no snapshot carries `null`. */
  readonly priorValue: PriorValue | null;
  readonly dissent: boolean;
  readonly authorRole: AuthorRole;
  readonly proposer: Proposer;
  readonly status: ProposalStatus;
  readonly createdAt: string;
  readonly decidedAt: string | null;
  readonly decidedBy: string | null;
  readonly decidedAs: DecisionMode | null;
  /** Who or what decided the act: the name and the version of a rule, "validated manually by
   * the operator", or "decided by an AI reviewer". An older decision has none. */
  readonly decisionOrigin: string | null;
  /** The label of the claim for a reader (PU1): fixed words that tell who decided the act, and
   * the day. A candidate reads "Proposed — not checked". The record writes the words, and a
   * screen shows them as they are. */
  readonly originLabel: string | null;
  /** The group of a machine act: the acts of one call that name each other. It is a label and
   * a filter. A single act has none. */
  readonly batchId: string | null;
}

export interface Corpus {
  readonly documents: readonly DocumentRow[];
  readonly entities: readonly Entity[];
  readonly relations: readonly Relation[];
  readonly proposals: readonly Proposal[];
  /** One row per entity. The map reads this and never `Entity.geom`: the geometry column of an
   * entity says where it was located, and this says where the map draws it. The two differ for
   * the entity that inherits its point, and that difference is the whole reason this exists. */
  readonly positions: readonly MapPosition[];
  /** The words of each relation type. Every surface that words a relation reads the corpus, so
   * the list travels with it and no surface words a type from its key. */
  readonly relationTypes: RelationTypeVocabulary;
}
