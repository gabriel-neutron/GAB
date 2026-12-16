import { z } from 'zod';

import { documentId, rowsOf } from './fields.ts';
import { citationOf, passage } from './review-passage.ts';
import { defineTool } from './tool.ts';

const DECLARE = `SELECT public.declare_issuer_report($1::text, $2::uuid, $3::text, $4::date,
  $5::jsonb) AS stored`;

const row = z.object({ stored: z.boolean() });

export const declareIssuerReport = defineTool({
  name: 'declare_issuer_report',
  description:
    'Declares that a stored document is a dated statutory report or IFRS report of one company ' +
    'about itself: an annual report, a list of holders on a stated date, financial statements. ' +
    'The rule self_report then accepts a fact of the company about itself (its own holders, its ' +
    'board, its own values and figures, and not its stakes in other companies) that this report states, when the report ' +
    'is at most 24 months old on the day of the rule (ADR 0042). The public text says "reported ' +
    'by the company itself" with the date of the report. Never declare a press release, a press ' +
    'article, a presentation or a copy on another site. The database refuses a company that is ' +
    'not a company or a bank of the record, a document that is not on a website of the company ' +
    'that the record holds (give the website first, as a fact), a press release or an article, ' +
    'a date in the future or after the retrieval, and a passage that does not hold the year of ' +
    'the date. The passage is a passage of the same document that gives the date of the report. ' +
    'A declaration is written once. Read the document first (find_document, document_text). ' +
    'Never declare a document that you used to propose a fact: a new reviewer agent declares it.',
  input: z.strictObject({
    document: documentId.describe('the id of the report, from find_document'),
    issuerId: z.uuid().describe('the id of the company that wrote the report, from read_entity'),
    kind: z
      .enum(['statutory', 'ifrs'])
      .describe('statutory for a report under national law, ifrs for IFRS financial statements'),
    reportDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .describe('the date of the report, as the report states it (YYYY-MM-DD)'),
    passage,
  }),
  output: z.strictObject({ stored: z.boolean() }),
  run: async (session, input) => {
    const cited = await citationOf(session, input.passage);
    const [held] = await rowsOf(session, row, DECLARE, [
      input.document,
      input.issuerId,
      input.kind,
      input.reportDate,
      JSON.stringify(cited),
    ]);
    if (held === undefined) throw new Error('the declaration returned no row');
    return held;
  },
});
