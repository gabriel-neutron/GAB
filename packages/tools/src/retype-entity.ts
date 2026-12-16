import { z } from 'zod';

import { rowsOf } from './fields.ts';
import { origin } from './review-correction.ts';
import { why } from './review-decision.ts';
import { citationOf, passage } from './review-passage.ts';
import { defineTool } from './tool.ts';

const RETYPE = 'SELECT public.ai_retype_entity($1::uuid, $2::text, $3::jsonb, $4::text) AS said';

const row = z.object({
  said: z.object({
    retype: z.uuid(),
    entity: z.uuid(),
    name: z.string(),
    before: z.string(),
    after: z.string(),
  }),
});

export const retypeEntity = defineTool({
  name: 'retype_entity',
  description:
    'Gives an accepted entity its correct type, when a passage shows that the type is wrong: ' +
    'for example a company that a source called a bank. The entity keeps its id, its name, its ' +
    'values, its relations and its documents. The record writes one act, the change of the ' +
    'type, with the origin "decided by an AI reviewer", your reason and the cited passage, and ' +
    'its copy keeps the type before. A wrong correction is corrected the same way. The database ' +
    'refuses a type that is not in the vocabulary (list_vocabulary), the type that the entity ' +
    'holds, and a type under which another entity holds the same name: join those two with ' +
    'join_entities. Read the entity first (read_entity). Never correct an entity that you ' +
    'proposed: a new reviewer agent decides it.',
  input: z.strictObject({
    entityId: z.uuid().describe('the id of the entity, from read_entity'),
    type: z
      .string()
      .trim()
      .regex(/^[a-z][a-z_]*$/u)
      .describe('the correct type of the entity, a key of list_vocabulary'),
    passage,
    why,
  }),
  output: z.strictObject({
    retype: z.uuid(),
    entity: z.uuid(),
    name: z.string(),
    before: z.string(),
    after: z.string(),
    origin,
  }),
  run: async (session, input) => {
    const cited = await citationOf(session, input.passage);
    const [held] = await rowsOf(session, row, RETYPE, [
      input.entityId,
      input.type,
      JSON.stringify(cited),
      input.why,
    ]);
    if (held === undefined) throw new Error('the change of the type returned no row');
    return { ...held.said, origin: 'decided by an AI reviewer' as const };
  },
});
