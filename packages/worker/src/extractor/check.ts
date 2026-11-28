import type { Message } from '@gab/model';
import { checkAnswer, verdictsOf } from '@gab/tools/check-answer';
import type { CheckVerdict, ItemToCheck } from '@gab/tools/tool';
import { z } from 'zod';

import { ModelFailure, type Asked } from '../agents.ts';
import type { Queryable } from '../queryable.ts';
import type { ReaderConfig } from '../reader-config.ts';

// Departure: several exports, one job. The extractor and the cross-link command check each item
// with the model of another family, and keep each verdict with its act, in the same way.

/** One question to the checker. It throws a ModelFailure when the model stops the question. */
export type AskChecker = (question: {
  readonly messages: readonly Message[];
  readonly shape: typeof checkAnswer;
}) => Promise<Asked<z.output<typeof checkAnswer>>>;

// The door that keeps the verdict of the checker on one act. The rules read it, so an act with a
// passed check can be accepted with no step by hand.
const RECORD_CHECK = 'SELECT public.record_act_check($1::uuid, $2, $3, $4, $5, $6)';

/** The part of the answer of the propose tool that names the act of each item. */
export const proposed = z.object({
  proposals: z.array(
    z.object({
      ref: z.string(),
      proposalId: z.uuid(),
      disputed: z.boolean().default(false),
      droppedBounds: z.array(z.string()).default([]),
    }),
  ),
});

// Items that cite the same passages go to the checker in one question.
const byPassage = (items: readonly ItemToCheck[]): ItemToCheck[][] => {
  const groups = new Map<string, ItemToCheck[]>();
  for (const item of items) {
    const key = JSON.stringify(item.passages);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()];
};

/** A model of another family reads each item with its passage. A checker that fails gives no
 * verdict, and each item of its question is then written as disputed: a failure never drops an
 * item. */
export const checkItems = async (
  ask: AskChecker,
  checkPrompt: string,
  items: readonly ItemToCheck[],
): Promise<ReadonlyMap<string, CheckVerdict>> => {
  const checkGroup = async (
    group: readonly ItemToCheck[],
  ): Promise<(readonly [string, CheckVerdict])[]> => {
    let asked: Asked<z.output<typeof checkAnswer>>;
    try {
      asked = await ask({
        messages: [
          { role: 'system', content: checkPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              passages: group[0]?.passages ?? [],
              claims: group.map((item) => ({ ref: item.ref, ...item.claim })),
            }),
          },
        ],
        shape: checkAnswer,
      });
    } catch (cause) {
      if (cause instanceof ModelFailure) return [];
      throw cause;
    }
    if (asked.kind !== 'value') return [];
    return verdictsOf(
      group.map((item) => item.ref),
      asked.value,
    );
  };
  // One question at a time: each call is recorded on the one connection of the caller.
  const verdicts = new Map<string, CheckVerdict>();
  for (const group of byPassage(items))
    for (const [ref, verdict] of await checkGroup(group)) verdicts.set(ref, verdict);
  return verdicts;
};

/** Each act of the batch keeps the verdict of the checker on its item, also an act that an earlier
 * run wrote with no check. The record keeps the first check of an act, so a second call changes
 * nothing. An item with no verdict keeps no check. */
export const recordChecks = async (
  db: Queryable,
  config: Pick<ReaderConfig, 'reader' | 'checker'>,
  output: unknown,
  verdicts: ReadonlyMap<string, CheckVerdict>,
): Promise<void> => {
  for (const one of proposed.parse(output).proposals) {
    const said = verdicts.get(one.ref);
    if (said === undefined) continue;
    await db.query(RECORD_CHECK, [
      one.proposalId,
      config.checker.model,
      config.checker.family,
      config.reader.family,
      said.verdict,
      said.verdict === 'supported' ? null : said.reason,
    ]);
  }
};
