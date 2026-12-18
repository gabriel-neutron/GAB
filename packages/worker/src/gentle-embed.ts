// A full build loads the GPU of the PC for hours, and a PC stopped during such a build. A gentle
// run sends small batches, rests as long as each batch took, and waits while the PC is hot or full.

import { execFile } from 'node:child_process';
import { freemem } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

import type { Embed } from '@gab/tools/passage-index';

// Origin of the numbers: decided, not calibrated. Lower them when the PC still struggles.
const BATCH = 8;
const HOT_CELSIUS = 75;
const LOW_BYTES = 600e6;
// After the first batch the model is in memory, so less free memory is normal.
const LOADED_LOW_BYTES = 200e6;
const WAIT_MS = 30_000;
// A wait this long ends the run, so the script that started it can start again.
const MAX_WAITS = 40;
const SMI_TIMEOUT_MS = 10_000;

export interface Machine {
  /** The GPU temperature, or Infinity when nothing gives it: a GPU with no reading gets no load. */
  readonly celsius: () => Promise<number>;
  readonly freeBytes: () => number;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<unknown>;
}

const thisMachine: Machine = {
  celsius: () =>
    promisify(execFile)('nvidia-smi', ['--query-gpu=temperature.gpu', '--format=csv,noheader'], {
      timeout: SMI_TIMEOUT_MS,
    }).then(
      ({ stdout }) => {
        const read = Number.parseInt(stdout, 10);
        return Number.isNaN(read) ? Infinity : read;
      },
      () => Infinity,
    ),
  freeBytes: freemem,
  now: () => performance.now(),
  sleep,
};

/** The same vectors as `embed` gives, at about half of the load. */
export const gentleEmbed = (embed: Embed, machine: Machine = thisMachine): Embed => {
  let floor = LOW_BYTES;
  return async (texts) => {
    const vectors: number[][] = [];
    for (let at = 0; at < texts.length; at += BATCH) {
      for (let waits = 0; ; waits += 1) {
        const celsius = await machine.celsius();
        const free = machine.freeBytes();
        if (celsius < HOT_CELSIUS && free >= floor) break;
        if (waits === MAX_WAITS)
          throw new Error('the PC stayed too hot or too full for a load of the model');
        console.log(`waits: GPU at ${celsius} °C, ${Math.round(free / 1e6)} MB of memory free`);
        await machine.sleep(WAIT_MS);
      }
      const started = machine.now();
      vectors.push(...(await embed(texts.slice(at, at + BATCH))));
      floor = LOADED_LOW_BYTES;
      await machine.sleep(machine.now() - started);
    }
    return vectors;
  };
};
