// The known-link check of the search by meaning: for a fixed sample of accepted facts, does the
// search find a document that the fact cites? It reads the database and changes nothing.

import { ollamaEmbed, vectorText, WINDOW } from '@gab/tools/passage-index';
import { NEAREST } from '@gab/tools/search-passages';
import { Client } from 'pg';
import { z } from 'zod';

import { connectionString } from './db-runtime.ts';
import { chosenDatabase } from './test-database.ts';

const SIZE = 50;
const TOP = 10;
// Origin of the number: the panel of issue #1533 set it before the first run.
const BAR = 0.7;

// The question of a fact comes from names and values of the record, never from the cited words,
// which would make the check trivial. A fixed order gives the same sample on each run.
const SAMPLE = `WITH fact AS (
    SELECT p.id,
           coalesce(p.payload->>'label', s.label) AS name,
           concat_ws(' ', coalesce(p.payload->>'label', s.label),
             lower(coalesce(t.label, replace(p.payload->>'type', '_', ' '))), o.label,
             (SELECT string_agg(replace(a.key, '_', ' ') || ' ' || (a.value->>'v'), ', ')
                FROM jsonb_each(p.payload->'attrs') a)) AS sentence
      FROM public.proposals p
      LEFT JOIN public.entities s ON s.id = CASE
             WHEN p.op = 'create_relation' THEN (p.payload->>'src_id')::uuid
             WHEN p.target_kind = 'entity' THEN p.target_id END
      LEFT JOIN public.entities o ON p.op = 'create_relation'
                                 AND o.id = (p.payload->>'dst_id')::uuid
      LEFT JOIN public.relation_type t ON p.op = 'create_relation' AND t.key = p.payload->>'type'
     WHERE p.status = 'accepted'
       AND (p.op IN ('create_entity', 'create_relation')
            OR (p.op = 'update_attrs' AND p.target_kind = 'entity')))
  SELECT f.name, f.sentence,
         array_agg(DISTINCT c.doc_id::text) AS documents,
         bool_or(coalesce(d.mime, '') LIKE 'text/csv%') AS "table"
    FROM fact f
    JOIN public.citation c ON c.claim_id = f.id
    JOIN public.documents d ON d.id = c.doc_id
   WHERE f.name IS NOT NULL
   GROUP BY f.id, f.name, f.sentence
   ORDER BY md5(f.id::text || 'issue-1533')
   LIMIT $1::int`;

const fact = z.object({
  name: z.string(),
  sentence: z.string(),
  documents: z.array(z.string()),
  table: z.boolean(),
});

const found = z.object({ document: z.string() });

const client = new Client({
  connectionString: connectionString('superuser', chosenDatabase(process.env)),
});
await client.connect();
try {
  await client.query('SET default_transaction_read_only = on');
  const facts = (await client.query(SAMPLE, [SIZE])).rows.map((row) => fact.parse(row));
  const tables = facts.filter((held) => held.table).length;
  const others = facts.length - tables;
  console.log(`${facts.length} cited facts, recall of a cited document in the first ${TOP}`);
  for (const kind of ['sentence', 'name'] as const) {
    let outside = 0;
    let inside = 0;
    for (const held of facts) {
      const [vector] = await ollamaEmbed([held[kind]]);
      const rows = (
        await client.query(NEAREST, [vectorText(vector ?? []), [], TOP, WINDOW])
      ).rows.map((row) => found.parse(row));
      const hit = rows.some((row) => held.documents.includes(row.document));
      if (hit && held.table) inside += 1;
      else if (hit) outside += 1;
      else if (!held.table)
        console.log(`missed ${kind}: ${held[kind]} -> ${held.documents.join(' ')}`);
    }
    console.log(`${kind} queries: ${outside}/${others} outside CSV, ${inside}/${tables} CSV`);
    if (others > 0 && outside / others < BAR) {
      console.log(`  below the bar of ${BAR * 100}%`);
      process.exitCode = 1;
    }
  }
} finally {
  await client.end();
}
