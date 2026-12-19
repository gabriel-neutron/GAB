import { setTimeout as sleepFor } from 'node:timers/promises';

import { openStore, putObject, type RawStore } from '@gab/store';
import { endOcr } from '@gab/text';
import { endMetadata } from '@gab/tools/fetch-document';
import { hostGuards } from '@gab/tools/host-lease';
import { indexPending } from '@gab/tools/passage-index';
import { webOf } from '@gab/tools/web';
import { Pool } from 'pg';

import { agentAddress } from './address.ts';
import type { SubCommand } from './command.ts';
import { extractorAgentOf } from './extractor/extractor.ts';
import { leadAgentOf } from './lead/lead.ts';
import { makeLoader } from './loader/loader.ts';
import { mapperAgentOf } from './mapper/mapper.ts';
import { raterAgentOf } from './rater/rater.ts';
import { drainFactMarks } from './release/nato-pair.ts';
import { openRunner } from './runner.ts';

// Origin of the number: decided, not calibrated. A new document can be searched after this wait.
const INDEX_WAIT_MS = 10 * 60_000;

// Puts each new text into the index of search_passages. A model service that is down costs one
// line, and the next turn tries again.
const keepIndex = async (pool: Pool, signal: AbortSignal): Promise<void> => {
  while (!signal.aborted) {
    try {
      const run = await indexPending(pool, undefined, { signal });
      const [first] = run.failed;
      if (first !== undefined)
        console.error(`the text index failed on ${first.id}: ${first.reason}`);
    } catch (cause) {
      console.error('the text index failed', cause instanceof Error ? cause.message : cause);
    }
    await sleepFor(INDEX_WAIT_MS, undefined, { signal }).catch(() => undefined);
  }
};

// Origin of the number: decided, not calibrated. A release empties the rest of the queue itself.
const FACT_MARK_WAIT_MS = 60_000;

// Judges again the NATO pair of each fact that a write touched, so a release finds few facts left
// in the queue. A fault costs one line, and the next turn tries again.
const keepFactMarks = async (pool: Pool, signal: AbortSignal): Promise<void> => {
  while (!signal.aborted) {
    await drainFactMarks(pool).catch((cause: unknown) => {
      console.error('the NATO pair refresh failed', cause instanceof Error ? cause.message : cause);
    });
    await sleepFor(FACT_MARK_WAIT_MS, undefined, { signal }).catch(() => undefined);
  }
};

/** Takes the queued jobs, at most RUNNER_CONCURRENCY at the same time, until a stop signal. This is the one sub-command that
 * claims a job. */
export const runCommand: SubCommand = async () => {
  const concurrency = Number(process.env['RUNNER_CONCURRENCY']);
  if (!Number.isInteger(concurrency) || concurrency < 1)
    throw new Error('RUNNER_CONCURRENCY must be a whole number above zero.');

  // A stop signal ends the wait at once and the loop after the job in hand. A job that is cut off
  // by a kill keeps its row running, and the next start of the runner puts it back in the queue.
  const stop = new AbortController();
  for (const name of ['SIGINT', 'SIGTERM'] as const) process.once(name, () => stop.abort());

  // The configuration is read at the start. A value of one agent that is absent or wrong writes
  // one line with its name, and fails each job of that agent with that reason. The other agents
  // run.
  const stores: RawStore[] = [];
  // The loader writes one report for each load, so it opens the store when it first writes.
  const loaderStore = (): RawStore => {
    const store = openStore();
    stores.push(store);
    return store;
  };
  let reportStore: RawStore | undefined;
  const agents = [
    extractorAgentOf(process.env),
    mapperAgentOf(process.env),
    raterAgentOf(process.env),
    makeLoader({
      store: {
        put: (object) => {
          reportStore ??= loaderStore();
          return putObject(reportStore, object);
        },
      },
    }),
    leadAgentOf(process.env, () => {
      const store = openStore();
      stores.push(store);
      return {
        store: { put: (object) => putObject(store, object) },
        web: webOf(process.env),
        ...hostGuards(process.env),
        now: () => new Date(),
      };
    }),
  ];

  // One connection keeps the lock and the jobs share the rest, so the pool holds one more for each slot, and a few spare for the layout refresh.
  const pool = new Pool({ connectionString: agentAddress(), max: concurrency + 5 });
  // Without a listener, the error of an idle connection ends the process.
  pool.on('error', (error) => {
    console.error('an idle database connection failed', error.message);
  });
  let runner: Awaited<ReturnType<typeof openRunner>> | undefined;
  try {
    runner = await openRunner({
      db: pool,
      // One client of the pool keeps the lock. Release destroys it, so its session ends and the
      // server drops the lock.
      lock: async () => {
        const client = await pool.connect();
        client.on('error', (error) => {
          console.error('the lock connection failed', error.message);
        });
        return {
          query: (text, values) => client.query(text, values),
          release: () => {
            client.release(true);
            return Promise.resolve();
          },
        };
      },
      agents,
      concurrency,
      sleep: (ms) => sleepFor(ms, undefined, { signal: stop.signal }).catch(() => undefined),
      now: () => performance.now(),
    });
    // A runner that ends also ends the index and pair loops, so the process can end.
    await Promise.all([
      runner.run(stop.signal).finally(() => stop.abort()),
      keepIndex(pool, stop.signal),
      keepFactMarks(pool, stop.signal),
    ]);
  } finally {
    // The fetch tool keeps an exiftool process and an OCR thread, and each one holds the event
    // loop open until it ends.
    await runner?.close();
    await Promise.all([pool.end(), endMetadata(), endOcr()]);
    for (const store of stores) store.client.destroy();
  }
  return 0;
};
