// The offline gate of a full-text search of the passages: for the facts that the search by meaning
// misses, would a full-text rank, fused with the vector rank, find the cited document? It reads the
// database, builds no index and changes nothing.

import { ollamaEmbed, vectorText, WINDOW } from '@gab/tools/passage-index';
import { NEAREST } from '@gab/tools/search-passages';
import { Client } from 'pg';
import { z } from 'zod';

import { connectionString } from './db-runtime.ts';
import { fact, SAMPLE, SIZE } from './passage-facts.ts';
import { chosenDatabase } from './test-database.ts';

const client = new Client({
  connectionString: connectionString('superuser', chosenDatabase(process.env)),
});
await client.connect();
try {
  await client.query('SET default_transaction_read_only = on');
  await client.query("SET statement_timeout = '25min'");
  const size = await client.query(
    "SELECT pg_size_pretty(pg_total_relation_size('public.document_text')) AS s",
  );
  console.log('document_text size', z.object({ s: z.string() }).parse(size.rows[0]).s);
  const facts = (await client.query(SAMPLE, [SIZE])).rows
    .map((row) => fact.parse(row))
    .filter((f) => f.reachable && !f.table);
  const names = [...new Set(facts.map((f) => f.name))];

  // vector top 100 for each name
  const vec = new Map<string, string[]>();
  for (const name of names) {
    const [v] = await ollamaEmbed([name]);
    const rows = (await client.query(NEAREST, [vectorText(v ?? []), [], 100, WINDOW])).rows;
    vec.set(
      name,
      rows.map((r: { document: string }) => r.document),
    );
  }
  const vecHit = facts.filter((f) =>
    (vec.get(f.name) ?? []).slice(0, 10).some((d) => f.documents.includes(d)),
  );
  const missed = facts.filter((f) => !vecHit.includes(f));
  const missedNames = [...new Set(missed.map((f) => f.name))];
  console.log(`names ${names.length}, facts ${facts.length}, vector hits ${vecHit.length}`);

  const t0 = Date.now();
  const res = await client.query(
    `WITH m AS MATERIALIZED (
       SELECT n.i, t.document_id, t.extractor, left(t.text, 100000) AS text, n.name
         FROM public.document_text t
         CROSS JOIN unnest($1::text[]) WITH ORDINALITY n(name, i)
        WHERE strpos(lower(t.text), lower(n.name)) > 0)
     SELECT m.i::int AS i, m.document_id::text AS doc,
            max(ts_rank_cd(to_tsvector('russian', m.text), phraseto_tsquery('russian', m.name)))::float8 AS r
       FROM m
      WHERE m.extractor = public.newest_text_extractor(m.document_id::text)
      GROUP BY m.i, m.document_id`,
    [missedNames],
  );
  console.log(`text scan ${Math.round((Date.now() - t0) / 1000)} s, ${res.rows.length} rows`);
  const text = new Map<string, { doc: string; r: number }[]>();
  for (const row of res.rows as { i: number; doc: string; r: number }[]) {
    const name = missedNames[row.i - 1] ?? '';
    text.set(name, [...(text.get(name) ?? []), { doc: row.doc, r: row.r }]);
  }
  let present = 0;
  let textHit = 0;
  let fusedHit = 0;
  const lines: string[] = [];
  for (const f of missed) {
    const cand = (text.get(f.name) ?? []).sort((a, b) => b.r - a.r || (a.doc < b.doc ? -1 : 1));
    const inText = cand.some((c) => f.documents.includes(c.doc));
    if (inText) present += 1;
    const tRank = cand.findIndex((c) => f.documents.includes(c.doc));
    const score = new Map<string, number>();
    (vec.get(f.name) ?? []).forEach((d, i) => score.set(d, (score.get(d) ?? 0) + 1 / (60 + i + 1)));
    cand
      .slice(0, 100)
      .forEach((c, i) => score.set(c.doc, (score.get(c.doc) ?? 0) + 1 / (60 + i + 1)));
    const top = [...score.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map((e) => e[0]);
    const fHit = top.some((d) => f.documents.includes(d));
    if (tRank !== -1 && tRank < 10) textHit += 1;
    if (fHit) fusedHit += 1;
    lines.push(
      `${f.name} | docs with name ${cand.length} | cited has name ${inText} | text rank ${tRank === -1 ? '-' : tRank + 1} | fused hit ${fHit}`,
    );
  }
  console.log(lines.join('\n'));
  console.log(
    `SUMMARY facts ${facts.length}; vector hits ${vecHit.length} (${((vecHit.length / facts.length) * 100).toFixed(0)}%); ` +
      `missed ${missed.length}; cited text holds name ${present}; text-only hits among missed ${textHit}; ` +
      `fused hits among missed ${fusedHit}; fused total ${vecHit.length + fusedHit}/${facts.length} ` +
      `(${(((vecHit.length + fusedHit) / facts.length) * 100).toFixed(0)}%)`,
  );
} finally {
  await client.end();
}
