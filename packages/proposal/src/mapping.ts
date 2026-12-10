import { z } from 'zod';

import { IDENTIFIER_KEYS, identifierKey } from './identifiers.ts';

/** How a page states a claim. The table states one word for every row. */
const MODALITIES = ['enacts', 'asserts', 'attributes', 'alleges', 'denies'] as const;

/** The patterns of a date column. A pattern outside the list is an expression, and a mapping
 * holds none. */
export const DATE_PATTERNS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY'] as const;

// Origin: decided, not calibrated. A column name of a real list is short, and a longer one is a
// cell that a broken header moved into the first line.
const COLUMN_LENGTH = 200;

const column = z
  .string()
  .min(1)
  .max(COLUMN_LENGTH)
  .describe('the name of a column, as the header writes it');

const key = z.string().min(1).describe('lower case words joined by one underscore');

/** The closed set of casts. Each one turns the text of a cell into one attribute value, and none
 * of them holds an expression. */
export const cast = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text') }),
  z.strictObject({ type: z.literal('number'), scale: z.number().int().min(0).max(12) }),
  z.strictObject({ type: z.literal('identifier') }),
  z.strictObject({ type: z.literal('date'), pattern: z.enum(DATE_PATTERNS) }),
  z.strictObject({ type: z.literal('boolean') }),
  z.strictObject({ type: z.literal('list'), separator: z.string().min(1).max(3) }),
  z
    .strictObject({ type: z.literal('ru_register') })
    .describe(
      'a number of the Russian register: ten or twelve digits are the tax number (tax_id), and ' +
        'thirteen or fifteen digits are the registration number (registration_number)',
    ),
]);

/** The keys that the Russian register cast fills. One column can fill the two keys, and each key
 * keeps only the numbers of its own length. */
const RU_REGISTER_KEYS = ['tax_id', 'registration_number'] as const;

// A number cast would drop the first zero of a Russian BIC, and a text cast would skip the check.
const IDENTIFIER_CAST_KEYS = ['lei', 'swift_bic', 'ru_bic'] as const;

export type Cast = z.infer<typeof cast>;

/** A lookup reads one column and finds the entity that holds its value under one key. `label`
 * finds the entity by its name, and it is the last key that a lookup tries. */
const lookupKey = z.union([identifierKey, z.literal('label')]);

export type LookupKey = z.infer<typeof lookupKey>;

const lookup = z.strictObject({ key: lookupKey, column });

/** A lookup of one end of a relation table. A name is no key, and a relation is loaded only
 * between two ends that an identifier finds, so the lookup of an end holds no `label`. */
const endLookup = z.strictObject({ key: identifierKey, column });

// External constraint: the column holds two ordinates in degrees of EPSG:4326, and code reads no
// other system.
const geom = z.union([
  z.strictObject({ geojson: column }),
  z.strictObject({ lon: column, lat: column }),
]);

const datedColumn = z.strictObject({ column, pattern: z.enum(DATE_PATTERNS) });

/** The attributes that a relation takes from the columns of its row, for example the share of an
 * ownership link. */
const relationAttrs = z
  .record(key, z.strictObject({ column, cast }))
  .refine((held) => Object.values(held).every((rule) => rule.cast.type !== 'ru_register'), {
    message: 'a relation takes no number of the Russian register',
  });

// One end of a relation is always the entity of the row, so a relation names the other end and
// the side that the row takes.
const relation = z
  .strictObject({
    type: key,
    row_is: z
      .enum(['src', 'dst'])
      .describe('the end of the relation that the entity of the row is'),
    other: lookup.describe(
      'finds the entity at the other end. The record holds it already, but a cell that splits creates a missing owner with its GEM identifier',
    ),
    other_type: key
      .optional()
      .describe('the entity type of the other end. The default is the type of the row'),
    split: z
      .strictObject({ separator: z.string().min(1).max(3) })
      .optional()
      .describe(
        'the cell of the other end holds many owners, each with its GEM identifier and its share ' +
          'in percent. The cell never splits when one owner lacks the identifier or the share',
      ),
    names: z
      .strictObject({
        separator: z.string().min(1).max(3),
        table: z.string().min(1).max(200).describe('the document of the approved name table'),
        whole: z
          .boolean()
          .optional()
          .describe(
            'the cell links only when it holds one name with a share of 100 percent, and the ' +
              'link takes no share',
          ),
      })
      .optional()
      .describe(
        'the cell of the other end holds names, each with an optional share in brackets. The ' +
          'approved name table gives the entity of each name',
      ),
    row_from: z
      .strictObject({ column })
      .optional()
      .describe(
        'the row end is not the entity of the row: it is the one party that this column names, ' +
          'found through the same name table',
      ),
    valid_from: datedColumn.optional(),
    valid_to: datedColumn.optional(),
    attrs: relationAttrs.optional(),
  })
  .refine((held) => held.row_from === undefined || held.names !== undefined, {
    message: 'a relation that takes its row end from a column reads names',
  })
  .refine((held) => held.names === undefined || held.split === undefined, {
    message: 'a relation reads its cell with split or with names, never with both',
  })
  .refine((held) => held.names === undefined || held.other.key === 'label', {
    message: 'a relation that reads names finds the other end by the key label',
  })
  .refine((held) => held.names === undefined || held.other_type !== undefined, {
    message: 'a relation that reads names gives the entity type of the other end',
  })
  .refine((held) => held.names === undefined || !('share_pct' in (held.attrs ?? {})), {
    message: 'a relation that reads names takes share_pct from the cell, so attrs has none',
  })
  .refine((held) => held.split === undefined || held.other.key === 'gem_entity_id', {
    message: 'a relation that splits its cell finds the other end by gem_entity_id',
  })
  .refine((held) => held.split === undefined || !('share_pct' in (held.attrs ?? {})), {
    message: 'a relation that splits its cell takes share_pct from the cell, so attrs has none',
  })
  .refine((held) => held.split === undefined || held.other_type !== undefined, {
    message: 'a relation that splits its cell names the entity type of the other end',
  });

/** One end of a relation table. The record holds the entity already, and the lookups find it. */
const linkEnd = z.strictObject({
  entity_type: key.describe('the type of the entity at this end, for a lookup by its name'),
  name: column
    .optional()
    .describe('the column of the name at this end, which the load report gives'),
  lookup: z
    .array(endLookup)
    .min(1)
    .max(4)
    .describe('how code finds the entity at this end in the record, by an identifier'),
});

/** A relation table: each row is one relation between two entities that the record holds, and
 * a row creates no entity. An ownership table gives the holder, the subject and the share. */
const links = z.strictObject({
  relation_type: key,
  src: linkEnd,
  dst: linkEnd,
  attrs: relationAttrs,
  valid_from: datedColumn.optional(),
  valid_to: datedColumn.optional(),
});

export type LinkEnd = z.infer<typeof linkEnd>;

/** The code lists that a column of a reporter or a partner can hold. The database turns each one
 * into a code of the fixed area list: Eurostat writes its own codes for Greece and for the EU, and UN
 * Comtrade writes a number (m49) for each country. */
export const AREA_CODES = ['iso3166', 'eurostat', 'm49'] as const;

/** The length of the period of a figure. A cell gives the ISO form: 2024, 2024-Q1, 2024-03 or
 * 2024-W05, and a day 2024-03-17. A month can also be written 202403, as UN Comtrade writes it. */
export const PERIODS = ['year', 'quarter', 'month', 'week', 'day'] as const;

/** The code lists of a product scope: SIEC (energy products), HS (customs) and CHPL. */
export const PRODUCT_SYSTEMS = ['siec', 'hs', 'chpl'] as const;

const area = z.strictObject({ column, codes: z.enum(AREA_CODES) });

/** An observation table: each row is one aggregated figure, and no row is an entity. The mapping
 * gives the words that hold for every row, and the columns of the rest. The licence of a figure
 * comes from the provider of its document, and never from a mapping that a model wrote. */
const observations = z.strictObject({
  measure: key.max(100).describe('what the figure counts, for example imports_natural_gas'),
  value: z.strictObject({ column }).describe('the column of the number'),
  unit: z
    .union([
      z.strictObject({ column }),
      z.strictObject({ constant: z.string().trim().min(1).max(40) }),
    ])
    .describe('the column of the unit, or one unit for every row. The unit is part of the key'),
  period: z.strictObject({ column, length: z.enum(PERIODS) }),
  reporter: area
    .optional()
    .describe(
      'the country or the group that reports the figure. Give none for a figure of the world, ' +
        'such as a world price: the table has no column of areas then',
    ),
  partner: area.optional().describe('the other country or group of a flow'),
  product: z.strictObject({ column, system: z.enum(PRODUCT_SYSTEMS) }).optional(),
  subject: linkEnd
    .extend({
      translate: z
        .record(z.string().min(1), z.string().min(1))
        .optional()
        .describe(
          'the identifier that the source writes under another name: a cell of the lookup column ' +
            'that this list names is read as its value, for example a port name as its UN/LOCODE',
        ),
    })
    .refine((held) => held.translate === undefined || held.lookup.length === 1, {
      message: 'a subject with a translate list has one lookup, and the list reads its column',
    })
    .optional()
    .describe('the entity of the record that the figure is about, for example a pipeline'),
  method: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe(
      'how the source makes the figure, for example "imports reported by the importer" or ' +
        '"mirror figure reported by the partner"',
    ),
  flag: column.optional().describe('the column of the mark beside a value, such as p'),
});

export type ObservationRows = z.infer<typeof observations>;

/** A wide table (ADR 0032): the months are columns and the measures are rows. Each cell under a
 * month header is one figure, and the mapping names the rows to read by their position, because
 * the labels of the rows repeat under different parents. A world figure has no reporter, and the
 * unit is one constant. */
const wideObservations = z
  .strictObject({
    wide: z.strictObject({
      rows: z
        .array(
          z.strictObject({
            position: z
              .number()
              .int()
              .min(1)
              .describe('the place of the row among the rows under the header, from 1'),
            measure: key.max(100).describe('what the figures of this row count'),
          }),
        )
        .min(1)
        .max(50),
    }),
    unit: z.strictObject({ constant: z.string().trim().min(1).max(40) }),
    method: z.string().trim().min(1).max(200).describe('how the source makes the figure'),
  })
  .refine(
    (held) =>
      new Set(held.wide.rows.map((one) => one.position)).size === held.wide.rows.length &&
      new Set(held.wide.rows.map((one) => one.measure)).size === held.wide.rows.length,
    { message: 'each row of a wide table has its own position and its own measure' },
  );

export type WideRows = z.infer<typeof wideObservations>;

/** The kinds of asset. An asset is an entity of the facility type, and its kind tells a field from
 * a pipeline segment. The list is closed, so a filter and a release can group the assets. */
export const ASSET_KINDS = [
  'field',
  'pipeline_segment',
  'refinery',
  'export_terminal',
  'lng_plant',
] as const;

/** A constant attribute: the mapping gives its value, and no column does. A table that holds only
 * oil and gas fields sets the asset kind once. */
const constants = z
  .record(key, z.union([z.string().min(1).max(200), z.number(), z.boolean()]))
  .refine((held) => Object.keys(held).every((name) => name === 'asset_kind'), {
    message: 'the only constant attribute is asset_kind',
  })
  .refine(
    (held) =>
      held['asset_kind'] === undefined || ASSET_KINDS.some((kind) => kind === held['asset_kind']),
    { message: `asset_kind is one of: ${ASSET_KINDS.join(', ')}` },
  );

/** An attribute of a table where many rows state one entity, for example a series by year. The
 * key of the attribute is the key of the rule with the cells of `key_by` added, and a row whose
 * year is outside `years` gives nothing. */
const seriesAttr = z.strictObject({
  column,
  cast,
  key_by: z
    .array(column)
    .min(1)
    .max(3)
    .optional()
    .describe('the columns whose cells (lower case, joined by an underscore) end the key'),
  years: z
    .strictObject({ column, from: z.number().int(), to: z.number().int() })
    .optional()
    .describe('the column of the year, and the years that the load keeps, both ends included'),
});

const entityRows = z
  .strictObject({
    entity_type: key,
    label: column,
    lookup: z
      .array(lookup)
      .min(1)
      .max(4)
      .describe('how code finds the entity in the record before it proposes a new one'),
    geom: geom.optional(),
    attrs: z.record(key, seriesAttr),
    constants: constants.optional(),
  })
  // A column gives free words ("Oil Refinery"), so the kind of an asset is a constant only.
  .refine((held) => !('asset_kind' in held.attrs), {
    message: 'asset_kind is a constant of the table (rows.constants), never a column',
  })
  .refine((held) => Object.keys(held.constants ?? {}).every((name) => !(name in held.attrs)), {
    message: 'a constant attribute and an attribute of a column never share a key',
  })
  .refine(
    (held) =>
      Object.entries(held.attrs).every(
        ([name, rule]) =>
          rule.cast.type !== 'ru_register' || RU_REGISTER_KEYS.some((one) => one === name),
      ),
    { message: `the cast ru_register fills only ${RU_REGISTER_KEYS.join(' or ')}` },
  )
  // A register column holds a tax number in one row and a registration number in another, so a
  // mapping that reads it fills the two keys from the same column.
  .refine(
    (held) => {
      const read = RU_REGISTER_KEYS.map((name) => held.attrs[name]).filter(
        (rule) => rule?.cast.type === 'ru_register',
      );
      return read.length === 0 || (read.length === 2 && read[0]?.column === read[1]?.column);
    },
    { message: `the cast ru_register fills ${RU_REGISTER_KEYS.join(' and ')} from one column` },
  )
  .refine(
    (held) =>
      IDENTIFIER_CAST_KEYS.every(
        (name) => held.attrs[name] === undefined || held.attrs[name].cast.type === 'identifier',
      ),
    { message: `${IDENTIFIER_CAST_KEYS.join(', ')} take the cast identifier` },
  );

/** The rows of a table: each row is one entity, one relation (a relation table) or one figure
 * (an observation table). */
const rows = z.union([entityRows, links, observations, wideObservations], {
  // The union alone words each failure as "Invalid input". The key `relation_type` or `measure`
  // tells the branch that the model meant, so the retry gets the issues of that branch.
  error: (issue) => {
    const input: unknown = issue.input;
    const has = (name: string): boolean =>
      typeof input === 'object' && input !== null && name in input;
    const branch = has('relation_type') ? 1 : has('measure') ? 2 : has('wide') ? 3 : 0;
    const issues = issue.errors[branch] ?? [];
    if (issues.length === 0) return undefined;
    return issues
      .map((one) => (one.path.length === 0 ? one.message : `${one.path.join('.')}: ${one.message}`))
      .join('; ');
  },
});

export type EntityRows = z.infer<typeof entityRows>;
export type LinkRows = z.infer<typeof links>;

type Rows = EntityRows | LinkRows | ObservationRows | WideRows;

/** True when each row of the table is one relation, and no row is an entity. */
export const isLinkTable = (held: Rows): held is LinkRows => 'relation_type' in held;

/** True when each row of the table is one figure, and no row is an entity. */
export const isObservationTable = (held: Rows): held is ObservationRows => 'measure' in held;

/** True when the months are columns and each cell under a month is one figure (ADR 0032). */
export const isWideTable = (held: Rows): held is WideRows => 'wide' in held;

const draftFields = {
  table: z.string().trim().min(1).max(200),
  modality: z.enum(MODALITIES),
  publisher: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('the body that publishes the table. It is the author of each row'),
  rows,
  relations: z.array(relation).max(10),
};

// A relation table holds its one relation in its rows, and a figure is no entity, so neither
// gives a relation of an entity.
const linkTableHasNoRelations = (held: {
  readonly rows: Rows;
  readonly relations: readonly unknown[];
}): boolean =>
  (!isLinkTable(held.rows) && !isObservationTable(held.rows) && !isWideTable(held.rows)) ||
  held.relations.length === 0;
const NO_RELATIONS = {
  message: 'a relation table and an observation table give no relation, and relations is []',
};

/** What the model gives for one table. The tool adds the signature of the header. */
export const mappingDraft = z
  .strictObject(draftFields)
  .refine(linkTableHasNoRelations, NO_RELATIONS)
  // A name is not an identifier: the model has read a cell of names as a link to a record entity.
  // The operator may still write a name lookup (the payload allows it), and the model may not,
  // except through the approved name table (`names`).
  .refine(
    (held) => held.relations.every((one) => one.other.key !== 'label' || one.names !== undefined),
    {
      message: 'a relation finds the other end by an identifier, and a column of names gives none',
    },
  );

export type MappingDraft = z.infer<typeof mappingDraft>;

/** The payload of one `map_document` act. The database holds its top-level keys, and this schema
 * holds every key below them. */
export const mappingPayload = z
  .strictObject({ ...draftFields, header_sig: z.string().regex(/^[0-9a-f]{64}$/u) })
  .refine(linkTableHasNoRelations, NO_RELATIONS);

export type MappingPayload = z.infer<typeof mappingPayload>;

/** Each column that a mapping names, once. */
const namedColumns = (mapping: MappingDraft): string[] => {
  const dayColumns = (held: {
    readonly valid_from?: { readonly column: string } | undefined;
    readonly valid_to?: { readonly column: string } | undefined;
  }): string[] =>
    [held.valid_from, held.valid_to].flatMap((day) => (day === undefined ? [] : [day.column]));
  const attrColumns = (held: Readonly<Record<string, { readonly column: string }>> = {}) =>
    Object.values(held).map((one) => one.column);
  const { rows: held } = mapping;
  // A wide table reads the whole header: it names no column.
  if (isWideTable(held)) return [];
  if (isObservationTable(held))
    return [
      ...new Set([
        held.value.column,
        ...('column' in held.unit ? [held.unit.column] : []),
        held.period.column,
        ...(held.reporter === undefined ? [] : [held.reporter.column]),
        ...(held.partner === undefined ? [] : [held.partner.column]),
        ...(held.product === undefined ? [] : [held.product.column]),
        ...(held.subject === undefined
          ? []
          : [
              ...(held.subject.name === undefined ? [] : [held.subject.name]),
              ...held.subject.lookup.map((one) => one.column),
            ]),
        ...(held.flag === undefined ? [] : [held.flag]),
      ]),
    ];
  if (isLinkTable(held))
    return [
      ...new Set([
        ...[held.src, held.dst].flatMap((end) => [
          ...(end.name === undefined ? [] : [end.name]),
          ...end.lookup.map((one) => one.column),
        ]),
        ...attrColumns(held.attrs),
        ...dayColumns(held),
      ]),
    ];
  const { geom: where } = held;
  return [
    ...new Set([
      held.label,
      ...held.lookup.map((one) => one.column),
      ...(where === undefined ? [] : 'geojson' in where ? [where.geojson] : [where.lon, where.lat]),
      ...attrColumns(held.attrs),
      ...Object.values(held.attrs).flatMap((rule) => [
        ...(rule.key_by ?? []),
        ...(rule.years === undefined ? [] : [rule.years.column]),
      ]),
      ...mapping.relations.flatMap((one) => [
        one.other.column,
        ...dayColumns(one),
        ...attrColumns(one.attrs),
      ]),
    ]),
  ];
};

/** The columns that a mapping names and the header lacks, each with the sentence that says what
 * to correct. */
export const missingColumns = (mapping: MappingDraft, header: readonly string[]): string[] =>
  namedColumns(mapping)
    .filter((name) => !header.includes(name))
    .map((name) => `the column "${name}" is not in the header. Use one of: ${header.join(', ')}`);

// External constraint: GEM writes the identifier of an entity as "E" and digits.
export const GEM_ENTITY = /\bE\d{6,}\b/gu;

/** The relations that split a column which holds no GEM identifier in any row, each with the
 * sentence that says what to correct. A column of names splits into no entity that the record
 * holds, so the load would refuse each cell. */
export const splitFaults = (
  mapping: MappingDraft,
  header: readonly string[],
  rows: readonly (readonly string[])[],
): string[] =>
  mapping.relations.flatMap((one) => {
    if (one.split === undefined) return [];
    const at = header.indexOf(one.other.column);
    const named = at >= 0 && !rows.some((row) => (row[at] ?? '').match(GEM_ENTITY) !== null);
    return named
      ? [
          `the column "${one.other.column}" holds no GEM identifier in any row, so the relation does not split. Remove the relation`,
        ]
      : [];
  });

/** The words of the record that a mapping can use: the live entity types and relation types. */
export interface MappingVocabulary {
  readonly entityTypes: readonly string[];
  readonly relationTypes: readonly string[];
}

/** The words of a mapping that the record does not hold, each with the sentence that says what to
 * correct: an entity type or a relation type that is not live, and a lookup key that is not an
 * identifier of an asset (`opensanctions_id` for a facility). An asset is the type
 * `facility` with an asset kind, never a type `field`. */
export const vocabularyFaults = (
  mapping: MappingDraft,
  { entityTypes, relationTypes }: MappingVocabulary,
): string[] => {
  const faults: string[] = [];
  const type = (where: string, held: string): void => {
    if (!entityTypes.includes(held))
      faults.push(
        `${where} "${held}" is not an entity type of the record. Use one of: ` +
          `${entityTypes.join(', ')}. An asset is "facility" with the constant asset_kind`,
      );
  };
  const relationType = (where: string, held: string): void => {
    if (!relationTypes.includes(held))
      faults.push(
        `${where} "${held}" is not a relation type of the record. Use one of: ` +
          relationTypes.join(', '),
      );
  };
  const keys = (where: string, held: string, lookups: readonly { readonly key: string }[]) => {
    // Only an asset has a closed list of keys: the lists of a company or a person are a convention
    // of the writers, and a sanctions table finds a person by ofac_uid.
    if (held !== 'facility' && held !== 'port') return;
    const allowed: readonly string[] = IDENTIFIER_KEYS[held];
    for (const { key: name } of lookups)
      if (name !== 'label' && !allowed.includes(name))
        faults.push(
          `${where} key "${name}" is not an identifier of the type ${held}. Use one of: ` +
            [...allowed, 'label'].join(', '),
        );
  };
  const { rows: held } = mapping;
  if (isWideTable(held)) return faults;
  if (isObservationTable(held)) {
    if (held.subject !== undefined) {
      type('rows.subject.entity_type', held.subject.entity_type);
      keys('rows.subject.lookup', held.subject.entity_type, held.subject.lookup);
    }
    return faults;
  }
  if (isLinkTable(held)) {
    relationType('rows.relation_type', held.relation_type);
    for (const [where, end] of [
      ['rows.src', held.src],
      ['rows.dst', held.dst],
    ] as const) {
      type(`${where}.entity_type`, end.entity_type);
      keys(`${where}.lookup`, end.entity_type, end.lookup);
    }
    return faults;
  }
  type('rows.entity_type', held.entity_type);
  keys('rows.lookup', held.entity_type, held.lookup);
  for (const [index, one] of mapping.relations.entries()) {
    relationType(`relations.${String(index)}.type`, one.type);
    // With no other_type, the far end can be of another type, so its key is not checked.
    if (one.other_type === undefined) continue;
    type(`relations.${String(index)}.other_type`, one.other_type);
    keys(`relations.${String(index)}.other`, one.other_type, [one.other]);
  }
  return faults;
};
