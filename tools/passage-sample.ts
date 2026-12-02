// The known-link check of the search by meaning: for a fixed sample of accepted facts, does the
// search find a document that the fact cites? It reads the database and changes nothing.

import { ollamaEmbed, vectorText, WINDOW } from '@gab/tools/passage-index';
import { PASSAGES, wordsOf } from '@gab/tools/search-passages';
import { Client } from 'pg';
import { z } from 'zod';

import { connectionString } from './db-runtime.ts';
import { fact, SAMPLE, SIZE } from './passage-facts.ts';
import { chosenDatabase } from './test-database.ts';

const TOP = 10;
// A miss is read at this depth, to tell a near miss from a far one.
const DEEP = 100;
// Origin of the number: decided before the first run, not calibrated.
const BAR = 0.7;

const found = z.object({ document: z.string() });

const client = new Client({
  connectionString: connectionString('superuser', chosenDatabase(process.env)),
});
await client.connect();
try {
  await client.query('SET default_transaction_read_only = on');
  const all = (await client.query(SAMPLE, [SIZE])).rows.map((row) => fact.parse(row));
  const facts = all.filter((held) => held.reachable);
  const tables = facts.filter((held) => held.table).length;
  const others = facts.length - tables;
  console.log(
    `${all.length} cited facts, ${all.length - facts.length} with no vector (left out), ` +
      `recall of a cited document in the first ${TOP}`,
  );
  const asked = new Map<string, number[]>();
  for (const kind of ['sentence', 'name'] as const) {
    // "meaning" is the search by meaning alone, "fused" is the tool as an agent calls it.
    for (const mode of ['meaning', 'fused'] as const) {
      let outside = 0;
      let inside = 0;
      for (const held of facts) {
        // One model call for each question, whatever the mode.
        const known = asked.get(held[kind]);
        const vector = known ?? (await ollamaEmbed([held[kind]]))[0];
        if (known === undefined && vector !== undefined) asked.set(held[kind], vector);
        const words = mode === 'fused' ? wordsOf(held[kind], undefined) : '';
        const rows = (
          await client.query(PASSAGES, [vectorText(vector ?? []), [], DEEP, WINDOW, words])
        ).rows.map((row) => found.parse(row));
        const rank = rows.findIndex((row) => held.documents.includes(row.document));
        const hit = rank !== -1 && rank < TOP;
        if (hit && held.table) inside += 1;
        else if (hit) outside += 1;
        else if (!held.table && mode === 'fused')
          console.log(
            `missed ${kind}: ${held[kind]} -> ${held.documents.join(' ')} ` +
              `(rank ${rank === -1 ? `over ${DEEP}` : rank + 1})`,
          );
      }
      console.log(
        `${kind} queries, ${mode}: ${outside}/${others} outside tables, ${inside}/${tables} tables`,
      );
      if (mode === 'fused' && others > 0 && outside / others < BAR) {
        console.log(`  below the bar of ${BAR * 100}%`);
        process.exitCode = 1;
      }
    }
  }
} finally {
  await client.end();
}
