import { openBudget, openModel, REASON, type Message, type Question } from '@gab/model';
import { proposeOf } from '@gab/tools/propose';
import { callTool, type CheckVerdict, type Session } from '@gab/tools/tool';
import { z } from 'zod';

import { ModelFailure, type Asked } from '../agents.ts';
import { checkItems, proposed, recordChecks } from '../extractor/check.ts';
import { chunkAnswer, vocabularyOf } from '../extractor/extractor.ts';
import { screenBatch, type ScreenItem } from '../extractor/screen.ts';
import type { Queryable } from '../queryable.ts';
import type { ModelConfig, ReaderConfig } from '../reader-config.ts';
import { recordModelCall } from '../runner.ts';
import {
  knownIn,
  names,
  needlesOf,
  standsAlone,
  type Known,
  type Passage,
  type Subject,
} from './mentions.ts';

const AGENT = { name: 'cross-link', version: 'v1' };

// Origin of the numbers: decided, not calibrated. A passage is the words around one mention, and
// six passages of 2,000 characters keep the question short: the reader of 2026-11 is a reasoning
// model, and with eight passages of 3,000 characters half of its answers stopped at the token
// limit.
const RADIUS = 1000;
const MAX_HITS = 40;
const MAX_PASSAGES = 6;
const MAX_KNOWN = 30;
const FEWER_PASSAGES = 2;

/** Makes the text that the search reads, on the connection of the search: each page of the newest
 * text of each document, in lower case and not compressed. Origin: measured on the record of
 * 2026-11, a search over the stored text takes 5 s, most of it to decompress the text and to put it
 * in lower case, and the agent role stops a statement after 30 s. On this table it takes 0.7 s. */
export const SEARCH_TEXT = [
  `CREATE TEMP TABLE cross_link_text
     (document_id text, extractor text, page int, size int, low text)`,
  'ALTER TABLE cross_link_text ALTER COLUMN low SET STORAGE EXTERNAL',
  `INSERT INTO cross_link_text
     SELECT t.document_id, t.extractor, t.page, length(t.text), lower(t.text)
       FROM public.documents d JOIN public.document_text t ON t.document_id = d.id
      WHERE d.doc_type <> ALL($1::text[])
        AND t.extractor = public.newest_text_extractor(t.document_id::text)`,
] as const;

// shortcut: only the first mention of each name in a page gives a passage, add each mention when a
// long report names the subject in more than one place.
const HITS = `SELECT h.document_id AS document, h.page, d.title, h.needle,
    least(h.pos, $2::int + 1)::int AS at,
    substr(t.text, greatest(1, h.pos - $2::int), $2::int * 2 + length(h.needle)) AS text
  FROM (SELECT c.document_id, c.extractor, c.page, c.size, n.needle, n.pos
          FROM cross_link_text c
          CROSS JOIN LATERAL (SELECT n.needle, strpos(c.low, n.needle) AS pos
                                FROM unnest($1::text[]) AS n(needle)) n
         WHERE n.pos > 0
         ORDER BY c.size, c.document_id, c.page
         LIMIT $3::int) h
  JOIN public.document_text t
    ON t.document_id = h.document_id AND t.extractor = h.extractor AND t.page = h.page
  JOIN public.documents d ON d.id = h.document_id
  ORDER BY h.size, h.document_id, h.page`;

const hitRows = z.array(
  z.object({
    document: z.string(),
    page: z.number().int(),
    title: z.string(),
    needle: z.string(),
    at: z.number().int(),
    text: z.string(),
  }),
);

// The relations that the record holds between the entities of one question.
const RELATIONS = `SELECT r.type, r.src_id::text AS src, r.dst_id::text AS dst FROM api.relation r
  WHERE r.src_kind = 'entity' AND r.dst_kind = 'entity'
    AND r.src_id = ANY($1::uuid[]) AND r.dst_id = ANY($1::uuid[])`;

const relationRows = z.array(z.object({ type: z.string(), src: z.string(), dst: z.string() }));

/** Why code dropped an item of the model before the write. */
export type LinkDrop =
  | 'not_a_link_act'
  | 'end_outside_the_question'
  | 'relation_in_the_record'
  | 'unknown_type'
  | 'sanction_relation'
  | 'value_in_the_record'
  | 'private_value_of_a_person'
  | 'passage_outside_the_question';

// A private value of a natural person is never proposed: the publication rule of the extractor.
const PRIVATE_KEY = /address|phone|e_?mail|passport|national_id|residen/iu;

// A listing in a sanctions act has its own rules (a designation or a sectoral measure), and the
// sanctions path proposes it. This command links actors.
const SANCTION_TYPES: ReadonlySet<string> = new Set([
  'designated_by',
  'restricted_by',
  'exempted_by',
]);

const relationKey = (type: string, src: string, dst: string): string => `${type}|${src}|${dst}`;

interface LinkQuestion {
  readonly subject: Subject;
  /** The id of each entity that a relation may name: the subject and the known entities. */
  readonly ends: ReadonlySet<string>;
  /** The key of each relation that the record holds between these entities. */
  readonly held: ReadonlySet<string>;
  /** `document|page` of each passage that the model read. */
  readonly cited: ReadonlySet<string>;
}

/** Keeps the items that link or describe entities of the record: a relation between two entities of
 * the question, and new attribute values of the subject. Code drops every other item, so this
 * command never makes a new entity. */
export const screenLinks = (
  items: readonly ScreenItem[],
  question: LinkQuestion,
): { items: ScreenItem[]; dropped: Partial<Record<LinkDrop, number>> } => {
  const dropped: Partial<Record<LinkDrop, number>> = {};
  const drop = (reason: LinkDrop): [] => {
    dropped[reason] = (dropped[reason] ?? 0) + 1;
    return [];
  };
  const kept = items.flatMap((item): ScreenItem[] => {
    const { act } = item;
    if (item.evidence.some((one) => !question.cited.has(`${one.document}|${String(one.page)}`)))
      return drop('passage_outside_the_question');
    if (act.op === 'create_relation') {
      if ((act.srcKind ?? 'entity') !== 'entity' || (act.dstKind ?? 'entity') !== 'entity')
        return drop('end_outside_the_question');
      if (act.srcId === act.dstId || !question.ends.has(act.srcId) || !question.ends.has(act.dstId))
        return drop('end_outside_the_question');
      if (act.type === 'unknown') return drop('unknown_type');
      if (SANCTION_TYPES.has(act.type)) return drop('sanction_relation');
      if (question.held.has(relationKey(act.type, act.srcId, act.dstId)))
        return drop('relation_in_the_record');
      return [item];
    }
    if (act.op === 'update_attrs') {
      if (act.targetKind !== 'entity' || act.targetId !== question.subject.id)
        return drop('end_outside_the_question');
      const fresh = Object.entries(act.attrs).filter(
        ([key]) => !Object.hasOwn(question.subject.attrs, key),
      );
      if (fresh.length === 0) return drop('value_in_the_record');
      const open =
        question.subject.type === 'person'
          ? fresh.filter(([key]) => !PRIVATE_KEY.test(key))
          : fresh;
      if (open.length === 0) return drop('private_value_of_a_person');
      return [{ ...item, act: { ...act, attrs: Object.fromEntries(open) } }];
    }
    return drop('not_a_link_act');
  });
  return { items: kept, dropped };
};

/** The passages that name the subject, the richest first: a passage that names more entities of
 * the record comes first. Two hits with the same words give one passage. */
export const passagesOf = (
  hits: z.output<typeof hitRows>,
  index: ReadonlyMap<string, Known>,
  subjectId: string,
): { passages: Passage[]; known: Known[] } => {
  const seen = new Set<string>();
  const rated = hits.flatMap((hit) => {
    // The database finds the name inside a longer word too. Such a hit names another thing.
    const low = hit.text.toLowerCase();
    const whole =
      low.startsWith(hit.needle, hit.at - 1) && standsAlone(low, hit.at - 1, hit.needle.length);
    if (!(whole || names(low, hit.needle)) || seen.has(hit.text)) return [];
    seen.add(hit.text);
    const known = knownIn(hit.text, index).filter((one) => one.id !== subjectId);
    return [{ hit, known }];
  });
  rated.sort((a, b) => b.known.length - a.known.length);
  const kept = rated.slice(0, MAX_PASSAGES);
  const known = new Map(kept.flatMap((one) => one.known).map((one) => [one.id, one] as const));
  return {
    passages: kept.map(({ hit }) => ({
      document: hit.document,
      page: hit.page,
      title: hit.title,
      text: hit.text,
    })),
    known: [...known.values()].slice(0, MAX_KNOWN),
  };
};

/** The seams of one run. */
export interface LinkDeps {
  /** The connection of the agent role. The caller undoes its transaction for a dry-run. */
  readonly db: Queryable;
  readonly config: ReaderConfig;
  /** The pinned model of each configuration, made by the caller. */
  readonly language: (model: ModelConfig) => Parameters<typeof openModel>[0];
  readonly prompt: string;
  readonly checkPrompt: string;
  /** The entities that a passage can name, from `indexOf`. */
  readonly index: ReadonlyMap<string, Known>;
  /** The attribute keys that the record uses most for each entity type. The model takes a key of
   * the list when one fits, so one quantity keeps one key. */
  readonly keysOf: (type: string) => readonly string[];
  /** The connection that holds the table of SEARCH_TEXT. */
  readonly search: Queryable;
  /** The fewest attributes of an entity that is informed. An informed entity with no candidate
   * end costs no question. */
  readonly minAttrs: number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
}

/** What the command did for one entity. It is one line of the report file. */
export interface LinkLine {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  /** Why no question went to the model, when none did. */
  readonly skipped?: 'no_name_to_search' | 'no_mention' | 'no_candidate';
  readonly passages: number;
  readonly known: number;
  readonly proposed: number;
  readonly disputed: number;
  readonly dropped: Readonly<Record<string, number>>;
  readonly refusal?: string;
  /** The acts that the door took, for the operator to read after a dry-run. */
  readonly acts: readonly unknown[];
}

const NOTHING = { passages: 0, known: 0, proposed: 0, disputed: 0, dropped: {}, acts: [] };

/** Reads the stored passages that name one entity, asks the model for the relations and the
 * attribute values that they state, and proposes them through the same door as the extractor. A
 * model of another family checks each item first. The models write nothing. */
export const linkOne = async (deps: LinkDeps, subject: Subject): Promise<LinkLine> => {
  const { db, config } = deps;
  const session: Session = { query: (text, values) => db.query(text, values) };
  const line = { id: subject.id, type: subject.type, label: subject.label };

  const needles = needlesOf(subject);
  if (needles.length === 0) return { ...line, ...NOTHING, skipped: 'no_name_to_search' };
  const hits = hitRows.parse((await deps.search.query(HITS, [needles, RADIUS, MAX_HITS])).rows);
  const { passages, known } = passagesOf(hits, deps.index, subject.id);
  const counts = { ...NOTHING, passages: passages.length, known: known.length };
  if (passages.length === 0) return { ...line, ...counts, skipped: 'no_mention' };
  if (known.length === 0 && Object.keys(subject.attrs).length >= deps.minAttrs)
    return { ...line, ...counts, skipped: 'no_candidate' };

  const ends = [subject.id, ...known.map((one) => one.id)];
  const relations = relationRows.parse((await db.query(RELATIONS, [ends])).rows);
  const all = await vocabularyOf(session);
  // The model never reads a type that code drops, so it spends no thought on it.
  const open = (type: string): boolean => type !== 'unknown' && !SANCTION_TYPES.has(type);
  const words = {
    entityTypes: all.entityTypes,
    relationTypes: all.relationTypes.filter(open),
    datedRelationTypes: all.datedRelationTypes.filter(open),
    relationDefinitions: Object.fromEntries(
      Object.entries(all.relationDefinitions).filter(([type]) => open(type)),
    ),
  };
  const question: LinkQuestion = {
    subject,
    ends: new Set(ends),
    held: new Set(relations.map((one) => relationKey(one.type, one.src, one.dst))),
    cited: new Set(passages.map((one) => `${one.document}|${String(one.page)}`)),
  };

  // Both models spend one token budget for each entity, as they do for each job of the extractor.
  const budget = openBudget(config.tokenCap);
  const ask = async <T>(
    model: ModelConfig,
    asked: Omit<Question<T>, 'budget'>,
  ): Promise<Asked<T>> => {
    const answer = await openModel(deps.language(model), model.line, {
      record: (call) => recordModelCall(db, AGENT, null, call),
      sleep: deps.sleep,
      now: deps.now,
    }).ask<T>({ ...asked, budget });
    if (!answer.ok) throw new ModelFailure(answer.failure);
    const common = {
      callId: answer.callId,
      served: answer.served ?? model.model,
      tokens: answer.tokens,
    };
    if ('call' in answer) return { kind: 'call', call: answer.call, ...common };
    return { kind: 'value', value: answer.value, ...common };
  };

  const userOf = (some: readonly Passage[]): Message => ({
    role: 'user',
    content: JSON.stringify({
      subject,
      known,
      relations,
      passages: some,
      attributeKeys: deps.keysOf(subject.type),
      relationTypes: words.relationTypes,
      datedRelationTypes: words.datedRelationTypes,
      relationDefinitions: words.relationDefinitions,
    }),
  });
  const messages: Message[] = [{ role: 'system', content: deps.prompt }, userOf(passages)];
  // A reasoning model can spend its whole answer on its thought. The question then goes once more
  // with the richest passages only.
  let shortened = false;
  const read = async (): Promise<Asked<z.output<typeof chunkAnswer>>> => {
    try {
      return await ask(config.reader, { messages, shape: chunkAnswer });
    } catch (cause) {
      const cut = cause instanceof ModelFailure && cause.failure.kind === REASON.truncated;
      if (!cut || shortened || passages.length <= FEWER_PASSAGES) throw cause;
      shortened = true;
      messages[1] = userOf(passages.slice(0, FEWER_PASSAGES));
      return ask(config.reader, { messages, shape: chunkAnswer });
    }
  };
  const dropped: Record<string, number> = {};
  const count = (drops: Readonly<Record<string, number | undefined>>): void => {
    for (const [reason, n] of Object.entries(drops))
      dropped[reason] = (dropped[reason] ?? 0) + (n ?? 0);
  };

  // A refusal of the batch goes back to the model once, with the sentence of the tool.
  for (let retries = 1; ; retries -= 1) {
    const asked = await read();
    if (asked.kind !== 'value') return { ...line, ...counts, refusal: 'the model called a tool' };
    const linked = screenLinks(asked.value.items, question);
    const screened = screenBatch(linked.items, words, new Map());
    const drops = (): void => {
      count(linked.dropped);
      count(screened.dropped);
    };
    if (screened.items.length === 0) {
      drops();
      return { ...line, ...counts, dropped };
    }
    let verdicts: ReadonlyMap<string, CheckVerdict> = new Map();
    // A refusal of the door is an error of the database, and it ends the transaction of the caller.
    // The savepoint keeps the transaction, so the second answer and the calls of the models stay.
    await db.query('SAVEPOINT cross_link_propose');
    const made = await callTool(
      proposeOf(asked.callId),
      session,
      { items: screened.items },
      {
        now: () => new Date(),
        check: async (items) =>
          (verdicts = await checkItems((one) => ask(config.checker, one), deps.checkPrompt, items)),
      },
    );
    if (made.ok) {
      await recordChecks(db, config, made.output, verdicts);
      drops();
      const acts = proposed.parse(made.output).proposals;
      return {
        ...line,
        ...counts,
        proposed: acts.length,
        disputed: acts.filter((one) => one.disputed).length,
        dropped,
        acts: screened.items.map((item) => ({ act: item.act, evidence: item.evidence })),
      };
    }
    await db.query('ROLLBACK TO SAVEPOINT cross_link_propose');
    if (retries === 0) {
      drops();
      return { ...line, ...counts, dropped, refusal: made.refusal };
    }
    messages.push(
      { role: 'assistant', content: JSON.stringify(asked.value) },
      {
        role: 'user',
        content:
          `The tool refused the batch: ${made.refusal}. Give the whole answer again, ` +
          'corrected, in the same shape.',
      },
    );
  }
};
