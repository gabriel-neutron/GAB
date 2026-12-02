import { z } from 'zod';

import { isDoorRefusal, rowsOf } from './fields.ts';
import { defineTool, ToolRefusal } from './tool.ts';

const RECORD =
  'SELECT public.record_nothing_found($1::uuid, $2::text, $3::text[], $4::text)::text AS id';

const row = z.strictObject({ id: z.uuid() });

export const recordNothingFound = defineTool({
  name: 'record_nothing_found',
  description:
    'Records "nothing found in the local sources" for one item of one entity, so the map ' +
    'completeness report no longer shows it as work to do. Use it only after you read the main ' +
    'source of the node and the related documents, and found no statement of the link. Items: ' +
    '"operator" (who operates or owns a located asset), "parent" (the parent company of a ' +
    'company, a bank, a person or a state body: name the party whose parent you searched), ' +
    '"downstream" (the downstream installation of a field or a pipeline segment). It writes no ' +
    'fact in the graph, and no call changes or removes it.',
  input: z.strictObject({
    entityId: z.uuid(),
    item: z.enum(['operator', 'parent', 'downstream']),
    documents: z
      .array(z.string().min(1))
      .min(1)
      .describe('the id of each document that you read for this item'),
    note: z.string().max(2000).optional().describe('what you looked for'),
  }),
  output: z.strictObject({ recordId: z.uuid() }),
  async run(session, input) {
    try {
      const [made] = await rowsOf(session, row, RECORD, [
        input.entityId,
        input.item,
        input.documents,
        input.note ?? null,
      ]);
      if (made === undefined) throw new Error('the door wrote a record and returned no identifier');
      return { recordId: made.id };
    } catch (cause) {
      if (isDoorRefusal(cause)) throw new ToolRefusal(cause.message);
      throw cause;
    }
  },
});
