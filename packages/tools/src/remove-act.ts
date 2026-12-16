import { z } from 'zod';

import { rowsOf } from './fields.ts';
import { why } from './review-decision.ts';
import { citationOf, passage } from './review-passage.ts';
import { defineTool } from './tool.ts';

const REMOVE = 'SELECT public.ai_remove_act($1::uuid, $2::jsonb, $3::text) AS said';

const row = z.object({
  said: z.object({ removal: z.uuid(), act: z.uuid(), name: z.string() }),
});

export const removeAct = defineTool({
  name: 'remove_act',
  description:
    'Removes one accepted act of the record that is wrong: a new relation, a change of the values ' +
    'of an entity or of a relation, a change of the name of an entity (rename_entity), a ' +
    'start, an end, an added source or a removed source of a relation, or a figure ' +
    '(create_observation). Use it only when a ' +
    'passage shows that the act is wrong. To take out an ' +
    'act that waits, use reject_unit or reject_relation. A relation leaves the graph, with each ' +
    'later change of it. Each value, name, start or end that the act set goes back to the value ' +
    'before the act, or leaves the row, and each document that only the act added leaves the ' +
    'relation. A figure leaves the record. A value on an entity that a join absorbed is on ' +
    'the entity that stays. ' +
    'The act leaves each read of the graph, each export and each count. The ledger keeps it with ' +
    'the removal: the origin "decided by an AI reviewer", your reason, who and when. The ' +
    'database refuses these: an act that is not accepted, an act that is removed already, and ' +
    'another kind of act. It also refuses a relation that is an end of another relation or that ' +
    'an act in the queue names. It refuses a value that a later act set: remove that act first. ' +
    'Read the act and its cited passage first (read_decided, list_proposals). Never remove an ' +
    'act that you proposed: a new reviewer agent decides it.',
  input: z.strictObject({
    actId: z.uuid().describe('the id of the accepted act, from read_decided or list_proposals'),
    passage,
    why,
  }),
  output: z.strictObject({
    removal: z.uuid(),
    act: z.uuid(),
    name: z.string(),
    origin: z.literal('decided by an AI reviewer'),
  }),
  run: async (session, input) => {
    const cited = await citationOf(session, input.passage);
    const [held] = await rowsOf(session, row, REMOVE, [
      input.actId,
      JSON.stringify(cited),
      input.why,
    ]);
    if (held === undefined) throw new Error('the removal returned no row');
    return { ...held.said, origin: 'decided by an AI reviewer' as const };
  },
});
