import { z } from 'zod';

import { isDoorRefusal, rowsOf } from './fields.ts';
import { defineTool, ToolRefusal } from './tool.ts';

const RECORD =
  'SELECT public.record_nothing_found($1::uuid, $2::text, $3::text[], $4::text, $5::text, ' +
  '$6::text, $7::date, $8::text)::text AS id';

/** The registers that a search can name. The door of the database holds the same list. `other` is
 * a register that the list does not hold: the note names it. */
export const REGISTERS = ['ru_egrul', 'uk_psc', 'hk_companies_registry', 'other'] as const;

/** How a search of a register ends an ownership chain (#1570). */
export const REGISTER_CASES = ['not_published', 'no_record'] as const;

const registerSearch = z.strictObject({
  case: z
    .enum(REGISTER_CASES)
    .describe(
      'not_published: the register holds the company and does not publish its owner; ' +
        'no_record: the register holds no record of the company',
    ),
  register: z
    .enum(REGISTERS)
    .describe(
      'ru_egrul: the Russian company register; uk_psc: the UK register of persons with ' +
        'significant control; hk_companies_registry: the Hong Kong companies register; other: ' +
        'a register that this list does not hold, and the note names it',
    ),
  searchedOn: z.iso.date().describe('the day of the search, written as 2026-01-31'),
  query: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe('the name or the number that you searched, as you typed it'),
});

const row = z.strictObject({ id: z.uuid() });

export const recordNothingFound = defineTool({
  name: 'record_nothing_found',
  description:
    'Records "nothing found in the local sources" for one item of one entity, so the map ' +
    'completeness report no longer shows it as work to do. Use it only after you read the main ' +
    'source of the node and the related documents, and found no statement of the link. Items: ' +
    '"operator" (who operates or owns a located asset), "parent" (the parent company of a ' +
    'company, a bank, a person or a state body: name the party whose parent you searched), ' +
    '"downstream" (the downstream installation of a field or a pipeline segment). When you ' +
    'searched a register for the owner of a company, also give registerSearch with the item ' +
    '"parent": it states how the ownership chain of the company ends. The case is ' +
    '"not_published" when the register holds the company and does not publish its owner (for ' +
    'example the shareholders of a joint-stock company, or a nominee shareholder), and ' +
    '"no_record" when the register holds no record of the company. The documents then hold the ' +
    'stored answer of the register. Without registerSearch, the record is a search of the held ' +
    'documents only, and the chain stays "not searched". It writes no fact in the graph, and ' +
    'no call changes or removes it.',
  input: z.strictObject({
    entityId: z.uuid(),
    item: z.enum(['operator', 'parent', 'downstream']),
    documents: z
      .array(z.string().min(1))
      .min(1)
      .describe('the id of each document that you read for this item'),
    note: z.string().max(2000).optional().describe('what you looked for'),
    registerSearch: registerSearch
      .optional()
      .describe('the search of a register for the owner of a company; the item is "parent"'),
  }),
  output: z.strictObject({ recordId: z.uuid() }),
  async run(session, input) {
    try {
      const [made] = await rowsOf(session, row, RECORD, [
        input.entityId,
        input.item,
        input.documents,
        input.note ?? null,
        input.registerSearch?.case ?? null,
        input.registerSearch?.register ?? null,
        input.registerSearch?.searchedOn ?? null,
        input.registerSearch?.query ?? null,
      ]);
      if (made === undefined) throw new Error('the door wrote a record and returned no identifier');
      return { recordId: made.id };
    } catch (cause) {
      if (isDoorRefusal(cause)) throw new ToolRefusal(cause.message);
      throw cause;
    }
  },
});
