import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleepFor } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { openrouterModel, REASON } from '@gab/model';
import { Pool } from 'pg';
import { z } from 'zod';

import { agentAddress } from './address.ts';
import { ModelFailure } from './agents.ts';
import type { SubCommand } from './command.ts';
import type { Queryable } from './queryable.ts';
import { linkOne, SEARCH_TEXT, type LinkLine } from './cross-link/cross-link.ts';
import { indexOf, type Subject } from './cross-link/mentions.ts';
import { readExtractorConfig, type ModelConfig } from './reader-config.ts';

const USAGE =
  'Usage: pnpm worker cross-link --out <report file> [--type <entity type>] [--entity <id>] ' +
  '[--limit <count>] [--min-relations <count>] [--min-attrs <count>] [--skip-doc-types <a,b>] ' +
  '[--concurrency <count>] [--dry-run] [--reader-model <pinned model>] ' +
  '[--checker-model <pinned model>]. It takes each entity of the record that has fewer ' +
  'relations to another entity than --min-relations (a relation to a legal act does not count) ' +
  'or fewer attributes than --min-attrs. It reads the stored passages that name the entity, and ' +
  'it proposes the relations to other entities of the record and the attribute values that the ' +
  'passages state. It fetches no new source and makes no new entity. The report file gets one ' +
  'JSON line for each entity, and a second run skips the entities of the file. With --dry-run ' +
  'it asks the models, undoes each write, and keeps the acts in the report file. The models ' +
  'are the models of the extractor. --reader-model and --checker-model name another pinned ' +
  'model of the same family for one role.';

// Origin of the number: decided. Five failures of the model in a row are a fault of the service
// or a spent credit, and the next entity would fail too.
const MAX_FAILURES_IN_A_ROW = 5;

// The failures of the service or of the account. The entity is not at fault, so its line is not
// written and the next run reads it again.
const SERVICE_FAULTS: ReadonlySet<string> = new Set([
  REASON.network,
  REASON.credits,
  REASON.configuration,
  REASON.quota,
  REASON.servedOther,
]);

// A relation to a legal act is a sanction, and it links the entity to no other actor.
const SUBJECTS = `WITH ends AS (
    SELECT r.src_id AS id, d.type AS other FROM api.relation r
      JOIN api.entity d ON d.id = r.dst_id WHERE r.src_kind = 'entity' AND r.dst_kind = 'entity'
    UNION ALL
    SELECT r.dst_id, s.type FROM api.relation r
      JOIN api.entity s ON s.id = r.src_id WHERE r.src_kind = 'entity' AND r.dst_kind = 'entity')
  SELECT e.id::text AS id, e.type, e.label, e.attrs FROM api.entity e
  WHERE e.type <> 'legal_act'
    AND ($1::text IS NULL OR e.type = $1)
    AND CASE WHEN $2::uuid IS NOT NULL THEN e.id = $2
        ELSE (SELECT count(*) FROM ends x WHERE x.id = e.id AND x.other <> 'legal_act') < $3::int
          OR (SELECT count(*) FROM jsonb_object_keys(e.attrs)) < $4::int END
  ORDER BY e.id`;

const ALL = 'SELECT e.id::text AS id, e.type, e.label, e.attrs FROM api.entity e';

// The keys that at least three entities of a type hold, the most used first.
const KEYS = `SELECT e.type, k.key FROM api.entity e, jsonb_object_keys(e.attrs) AS k(key)
  GROUP BY e.type, k.key HAVING count(*) >= 3 ORDER BY e.type, count(*) DESC, k.key`;

const MAX_KEYS = 25;

const keyRows = z.array(z.object({ type: z.string(), key: z.string() }));

const subjects = z.array(
  z.object({
    id: z.string(),
    type: z.string(),
    label: z.string(),
    attrs: z.record(z.string(), z.unknown()),
  }),
);

const wholeNumber = (text: string, name: string): number => {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 0) throw new Error(`--${name} is a whole number.`);
  return value;
};

/** Gives 1 when an entity failed or the run stopped early, and 2 for a usage fault. */
export const crossLinkCommand: SubCommand = async (args) => {
  let given;
  try {
    const { values } = parseArgs({
      args: [...args],
      strict: true,
      options: {
        out: { type: 'string' },
        type: { type: 'string' },
        entity: { type: 'string' },
        limit: { type: 'string' },
        'min-relations': { type: 'string', default: '1' },
        'min-attrs': { type: 'string', default: '2' },
        'skip-doc-types': { type: 'string', default: 'register_entry' },
        concurrency: { type: 'string', default: '1' },
        'dry-run': { type: 'boolean', default: false },
        'reader-model': { type: 'string' },
        'checker-model': { type: 'string' },
      },
    });
    if (values.out === undefined) throw new Error('--out names the report file.');
    if (values.entity !== undefined && !z.uuid().safeParse(values.entity).success)
      throw new Error('--entity is the id of an entity.');
    given = {
      out: values.out,
      type: values.type ?? null,
      entity: values.entity ?? null,
      limit: values.limit === undefined ? Infinity : wholeNumber(values.limit, 'limit'),
      minRelations: wholeNumber(values['min-relations'], 'min-relations'),
      minAttrs: wholeNumber(values['min-attrs'], 'min-attrs'),
      skipDocTypes: values['skip-doc-types'].split(',').filter((one) => one !== ''),
      concurrency: Math.max(1, wholeNumber(values.concurrency, 'concurrency')),
      dryRun: values['dry-run'],
      readerModel: values['reader-model'],
      checkerModel: values['checker-model'],
    };
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The arguments are not usable.');
    console.error(USAGE);
    return 2;
  }

  const set = readExtractorConfig(process.env);
  // Another pinned model of the same family can read or check: it keeps the line of its role.
  const config = {
    ...set,
    reader: { ...set.reader, model: given.readerModel ?? set.reader.model },
    checker: { ...set.checker, model: given.checkerModel ?? set.checker.model },
  };
  const made = new Map<ModelConfig, ReturnType<typeof openrouterModel>>(
    [config.reader, config.checker].map((one) => [one, openrouterModel(one.model)]),
  );
  const language = (model: ModelConfig): ReturnType<typeof openrouterModel> => {
    const one = made.get(model);
    if (one === undefined) throw new Error('The command asks a model that it did not make.');
    return one;
  };
  const prompt = readFileSync(new URL('./cross-link/prompt.md', import.meta.url), 'utf8');
  const checkPrompt = readFileSync(new URL('./extractor/check-prompt.md', import.meta.url), 'utf8');

  // The entities that an earlier run of this report file ended, with or without a proposal.
  const done = new Set<string>();
  if (existsSync(given.out))
    for (const text of readFileSync(given.out, 'utf8').split('\n'))
      if (text.trim() !== '') done.add(z.object({ id: z.string() }).parse(JSON.parse(text)).id);

  mkdirSync(dirname(given.out), { recursive: true });

  const pool = new Pool({ connectionString: agentAddress(), max: given.concurrency + 2 });
  pool.on('error', (error) => {
    console.error('an idle database connection failed', error.message);
  });
  try {
    // A legal act is no end of a link between actors: the sanctions path proposes each listing.
    const index = indexOf(
      subjects.parse((await pool.query(ALL)).rows).filter((one) => one.type !== 'legal_act'),
    );
    const keys = new Map<string, string[]>();
    for (const one of keyRows.parse((await pool.query(KEYS)).rows))
      keys.set(one.type, [...(keys.get(one.type) ?? []), one.key].slice(0, MAX_KEYS));
    const waiting: Subject[] = subjects
      .parse(
        (await pool.query(SUBJECTS, [given.type, given.entity, given.minRelations, given.minAttrs]))
          .rows,
      )
      .filter((one) => !done.has(one.id))
      .slice(0, given.limit);
    console.log(`${String(waiting.length)} entities to read, ${String(done.size)} done before.`);

    // One connection holds the text of the search, and its queries run one after the other.
    const search = await pool.connect();
    const [create, store, fill] = SEARCH_TEXT;
    await search.query(create);
    await search.query(store);
    await search.query(fill, [given.skipDocTypes]);
    // A connection runs one query at a time, so each search waits for the search before it.
    let turn: Promise<unknown> = Promise.resolve();
    const inTurn: Queryable = {
      query: (text, values) => {
        const answer = turn.then(() => search.query(text, values));
        turn = answer.catch(() => undefined);
        return answer;
      },
    };

    const totals = { asked: 0, proposed: 0, disputed: 0, failed: 0 };
    let failuresInARow = 0;
    const slot = async (): Promise<void> => {
      for (;;) {
        const subject = waiting.shift();
        if (subject === undefined || failuresInARow >= MAX_FAILURES_IN_A_ROW) return;
        // One connection for each entity, so a dry-run undoes the writes of this entity alone.
        const client = await pool.connect();
        let line: LinkLine;
        try {
          await client.query('BEGIN');
          line = await linkOne(
            {
              db: client,
              config,
              language,
              prompt,
              checkPrompt,
              index,
              keysOf: (type) => keys.get(type) ?? [],
              search: inTurn,
              minAttrs: given.minAttrs,
              sleep: (ms) => sleepFor(ms),
              now: () => performance.now(),
            },
            subject,
          );
          await client.query(given.dryRun ? 'ROLLBACK' : 'COMMIT');
          failuresInARow = 0;
        } catch (cause) {
          // A failure of the model ends this entity only. The record keeps the failed call of a
          // real run.
          const failed = cause instanceof ModelFailure;
          await client
            .query(failed && !given.dryRun ? 'COMMIT' : 'ROLLBACK')
            .catch(() => undefined);
          if (!failed) throw cause;
          totals.failed += 1;
          console.error(`${subject.id} failed: ${cause.failure.reason}`);
          if (SERVICE_FAULTS.has(cause.failure.kind)) {
            failuresInARow += 1;
            continue;
          }
          // The question of this entity is at fault, and a second run would fail and pay again.
          // Its line names the reason, so the next run skips it.
          failuresInARow = 0;
          const failedLine: LinkLine = {
            id: subject.id,
            type: subject.type,
            label: subject.label,
            passages: 0,
            known: 0,
            proposed: 0,
            disputed: 0,
            dropped: {},
            acts: [],
            refusal: cause.failure.reason,
          };
          appendFileSync(given.out, `${JSON.stringify(failedLine)}\n`);
          continue;
        } finally {
          client.release();
        }
        appendFileSync(given.out, `${JSON.stringify(line)}\n`);
        if (line.skipped === undefined) totals.asked += 1;
        totals.proposed += line.proposed;
        totals.disputed += line.disputed;
      }
    };
    try {
      await Promise.all(Array.from({ length: given.concurrency }, slot));
    } finally {
      search.release(true);
    }

    console.log(
      `${String(totals.asked)} entities went to the model: ${String(totals.proposed)} acts ` +
        `${given.dryRun ? 'would be proposed' : 'proposed'}, ${String(totals.disputed)} of them ` +
        `disputed. ${String(totals.failed)} entities failed.`,
    );
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW)
      console.error('Stopped: the model failed five times in a row. Run the command again.');
    return totals.failed > 0 ? 1 : 0;
  } finally {
    await pool.end();
  }
};
