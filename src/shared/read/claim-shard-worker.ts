// The read of a shard of the claims, off the main thread. The shard of a hub entity is several
// megabytes, and its read held the page for 300 ms.

import { CLAIM_COLUMNS } from '@gab/release/claim-shards';
import { readReleaseRows } from '@gab/release/release-table';

export type ShardAnswer =
  { readonly rows: readonly Readonly<Record<string, string>>[] } | { readonly fault: string };

self.onmessage = (event: MessageEvent<string>) => {
  let answer: ShardAnswer;
  try {
    answer = { rows: readReleaseRows('claims.csv', event.data, CLAIM_COLUMNS) };
  } catch (cause) {
    answer = { fault: cause instanceof Error ? cause.message : 'The claims shard cannot be read.' };
  }
  self.postMessage(answer);
};
