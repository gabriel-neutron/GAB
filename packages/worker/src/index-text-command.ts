import { indexGaps, indexPending, indexWords, ollamaEmbed } from '@gab/tools/passage-index';
import { Client } from 'pg';

import { agentAddress } from './address.ts';
import type { SubCommand } from './command.ts';
import { gentleEmbed } from './gentle-embed.ts';

const USAGE = 'Usage: pnpm worker index-text [--gentle]';

/** Puts each stored text that the search by meaning does not hold into its index, and lists the
 * documents that it cannot hold in full. It gives 1 when a document failed. */
export const indexTextCommand: SubCommand = async (args) => {
  const gentle = args[0] === '--gentle';
  if (args.length > (gentle ? 1 : 0)) {
    console.error(USAGE);
    return 2;
  }
  const client = new Client({ connectionString: agentAddress() });
  await client.connect();
  try {
    const run = await indexPending(client, gentle ? gentleEmbed(ollamaEmbed) : ollamaEmbed, {
      progress: (done, of) => {
        if (done % 100 === 0 || done === of) console.log(`${done} of ${of} documents`);
      },
    });
    // The words of the documents that have vectors only. A pause keeps a gentle run gentle.
    const words = await indexWords(client, {
      pauseMs: gentle ? 200 : 0,
      progress: (done, of) => {
        if (done % 500 === 0 || done === of) console.log(`words: ${done} of ${of} documents`);
      },
    });
    console.log(`words given to ${words.done} documents`);
    console.log(`words failed: ${words.failed.length} documents`);
    for (const one of words.failed) console.log(`  ${one.id}: ${one.reason}`);
    const gaps = await indexGaps(client);
    console.log(`indexed: ${run.indexed} documents, ${run.passages} passages`);
    console.log(`no readable text: ${gaps.unreadable.length} documents`);
    for (const id of gaps.unreadable) console.log(`  ${id}`);
    console.log(`large table, head only in the index: ${gaps.capped.length} documents`);
    for (const id of gaps.capped) console.log(`  ${id}`);
    console.log(`failed: ${run.failed.length} documents`);
    for (const one of run.failed) console.log(`  ${one.id}: ${one.reason}`);
    if (run.left > 0) console.log(`not tried, the model service is down: ${run.left} documents`);
    return run.failed.length === 0 && words.failed.length === 0 ? 0 : 1;
  } finally {
    await client.end();
  }
};
