import { SHARE_IMPUTED_KEY, SHARE_KEY } from '@gab/proposal/share';

import { readCsv } from './csv.ts';
import { SiteReleaseFault } from './site-release-fault.ts';

// The origin of the number: 1,024 shards of the release of 2026-11-30 have a median of 51 kB and
// a 99th percentile of 0.3 MB. A shard that holds a hub entity stays as large as its claims.
const SHARDS = 1024;

/** The columns of claims.csv that the site reads. */
export const CLAIM_COLUMNS = [
  'claim_id',
  'claim_kind',
  'subject_kind',
  'subject_id',
  'subject_label',
  'attribute',
  'value',
  'origin_label',
  'licence',
  'document_id',
  'document_title',
  'document_address',
  'document_read_on',
  'page',
  'excerpt',
  'modality',
  'transcribed',
] as const;

/** The folder of the shards, beside claims.csv in the release folder of the site. */
export const CLAIM_SHARD_FOLDER = 'claim-shards';

/** The rows of claims.csv that the canvas of the map draws, as a path in the release folder. */
export const MAP_CLAIMS = `${CLAIM_SHARD_FOLDER}/map.csv`;

// The attributes that the canvas of the map reads: the stage of an asset in the chain, the symbol
// of a military unit and the share of an ownership line. Add a key here when the canvas reads one.
const MAP_ATTRIBUTES: ReadonlySet<string> = new Set([
  'asset_kind',
  'affiliation',
  'echelon',
  'domain',
  SHARE_KEY,
  SHARE_IMPUTED_KEY,
]);

const shardPath = (shard: number): string =>
  `${CLAIM_SHARD_FOLDER}/${shard.toString(16).padStart(3, '0')}.csv`;

/** The shard file that holds each claim about `entityId`, as a path in the release folder. */
export const claimShardOf = (entityId: string): string => {
  // FNV-1a on the UTF-16 units of the identifier: the build and the page get the same number.
  let hash = 0x811c9dc5;
  for (let at = 0; at < entityId.length; at += 1) {
    hash ^= entityId.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return shardPath(hash % SHARDS);
};

const BOM = '﻿';

// The preamble and the rows of one CSV file of the release. A row keeps its text as the file
// wrote it, so a shard reads with the same reader as claims.csv.
const partsOf = (path: string, text: string) => {
  let at = text.startsWith(BOM) ? BOM.length : 0;
  while (text.startsWith('#', at)) {
    const end = text.indexOf('\n', at);
    at = end < 0 ? text.length : end + 1;
  }
  const body = text.slice(at);
  const points = Array.from(body);
  const [header, ...rows] = readCsv(body).map((record) => ({
    fields: record.fields,
    text: points.slice(record.start, record.end).join(''),
  }));
  if (header === undefined) throw new SiteReleaseFault(`${path}: the file has no header`);
  const column = (name: string): number => {
    const index = header.fields.indexOf(name);
    if (index < 0) throw new SiteReleaseFault(`${path}: the file has no column ${name}`);
    return index;
  };
  return { preamble: text.slice(0, at), header: header.text, columns: header.fields, rows, column };
};

/** The shards of claims.csv, by path. A shard holds each row of a claim about one of its
 * entities: a value of the entity, a relation that starts or ends at it, and a value of such a
 * relation. So a row of a relation is in the shard of each end. A document that backs an entity
 * and that no claim of it cites is described by other claims only, so the shard of the entity
 * also holds the first row that cites it. That row can be one row of a claim about another
 * entity, so a shard is complete only for the claims of its own entities and of their relations.
 * The shard of a site also holds the claims about each event that occurred there, because the page of
 * the site shows its events. One more file holds the rows that the map draws (`MAP_CLAIMS`).
 * The rows keep the order of claims.csv. */
export const claimShards = (
  claimsText: string,
  relationsText: string,
  entitiesText: string,
): ReadonlyMap<string, string> => {
  const relations = partsOf('relations.csv', relationsText);
  const id = relations.column('id');
  const from = relations.column('from_id');
  const to = relations.column('to_id');
  const type = relations.column('type');
  const endsOf = new Map(
    relations.rows.map(({ fields }) => [fields[id] ?? '', [fields[from] ?? '', fields[to] ?? '']]),
  );

  const sitesOf = new Map<string, string[]>();
  for (const { fields } of relations.rows)
    if (fields[type] === 'occurred_at') {
      const event = fields[from] ?? '';
      sitesOf.set(event, [...(sitesOf.get(event) ?? []), fields[to] ?? '']);
    }

  const claims = partsOf('claims.csv', claimsText);
  const kind = claims.column('claim_kind');
  const subjectKind = claims.column('subject_kind');
  const subject = claims.column('subject_id');
  const object = claims.column('object_id');
  const document = claims.column('document_id');
  const attribute = claims.column('attribute');
  // Each shard is written, an empty one too: a host can answer an absent file with a page.
  const rowsOf = new Map<string, Set<number>>();
  for (let shard = 0; shard < SHARDS; shard += 1) rowsOf.set(shardPath(shard), new Set());
  const mapRows = new Set<number>();
  rowsOf.set(MAP_CLAIMS, mapRows);
  const firstRowOf = new Map<string, number>();
  claims.rows.forEach(({ fields }, row) => {
    const documentId = fields[document] ?? '';
    if (!firstRowOf.has(documentId)) firstRowOf.set(documentId, row);
    const subjectId = fields[subject] ?? '';
    const ends =
      fields[kind] === 'relation'
        ? [subjectId, fields[object] ?? '']
        : fields[subjectKind] === 'relation'
          ? (endsOf.get(subjectId) ?? [])
          : [subjectId];
    for (const end of ends)
      for (const id of [end, ...(sitesOf.get(end) ?? [])]) rowsOf.get(claimShardOf(id))?.add(row);
    if (MAP_ATTRIBUTES.has(fields[attribute] ?? '')) mapRows.add(row);
  });

  const entities = partsOf('entities.csv', entitiesText);
  const entity = entities.column('id');
  // A release written before the column has no documents of an entity.
  const documents = entities.columns.indexOf('document_ids');
  for (const { fields } of documents < 0 ? [] : entities.rows)
    for (const documentId of (fields[documents] ?? '').split(' ')) {
      const row = firstRowOf.get(documentId);
      if (documentId !== '' && row !== undefined)
        rowsOf.get(claimShardOf(fields[entity] ?? ''))?.add(row);
    }

  return new Map(
    [...rowsOf].map(([shard, rows]) => [
      shard,
      `${claims.preamble}${claims.header}\n${[...rows]
        .sort((one, other) => one - other)
        .map((row) => `${claims.rows[row]?.text ?? ''}\n`)
        .join('')}`,
    ]),
  );
};
