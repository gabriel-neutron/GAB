import { expect, test } from 'vitest';

import type { ScreenItem } from '../extractor/screen.ts';
import { passagesOf, screenLinks } from './cross-link.ts';
import { indexOf, knownIn, needlesOf, type Subject } from './mentions.ts';

const SUBJECT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const STRANGER = '00000000-0000-4000-8000-000000000003';

const entity = (id: string, type: string, label: string, attrs = {}): Subject => ({
  id,
  type,
  label,
  attrs,
});

const subject = entity(SUBJECT, 'company', 'Alfa Trading LLC', { tax_id: { v: '7700000001' } });

const evidence = [{ document: 'doc_1', page: 1, excerpt: 'Alfa Trading LLC is owned by Beta' }];
const item = (act: ScreenItem['act'], cited = evidence): ScreenItem => ({
  ref: 'r1',
  act,
  originator: 'OFAC',
  modality: 'asserts',
  evidence: cited,
});

const question = {
  subject,
  ends: new Set([SUBJECT, OWNER]),
  held: new Set([`operates|${OWNER}|${SUBJECT}`]),
  cited: new Set(['doc_1|1']),
};

test('the search uses the names and the numbers of an entity, and the IMO number of a vessel', () => {
  expect(needlesOf(subject)).toEqual(['alfa trading llc', '7700000001']);
  expect(needlesOf(entity(SUBJECT, 'person', 'IVANOV, Ivan Petrovich'))).toEqual([
    'ivanov, ivan petrovich',
    'ivan petrovich ivanov',
    'ivan ivanov',
  ]);
  expect(needlesOf(entity(SUBJECT, 'vessel', 'LADY', { imo: { v: '9074729' } }))).toEqual([
    '9074729',
  ]);
  expect(needlesOf(entity(SUBJECT, 'company', 'Alfa'))).toEqual([]);
});

test('a passage names an entity only by its whole name, and never by a name that two entities share', () => {
  const index = indexOf([
    entity(OWNER, 'company', 'Beta Holding'),
    entity(STRANGER, 'company', 'Beta Holding Finance'),
    entity('a', 'company', 'Gamma Bank'),
    entity('b', 'bank', 'Gamma Bank'),
    entity('c', 'vessel', 'Beta Holding', { imo: { v: '9074729' } }),
    entity('d', 'person', 'IVANOV, Ivan Petrovich'),
  ]);
  const ids = (text: string): string[] => knownIn(text, index).map((one) => one.id);
  expect(ids('It is owned by Beta Holding.')).toEqual([OWNER]);
  expect(ids('It is owned by Beta Holding Finance.')).toEqual([STRANGER]);
  expect(ids('Beta Holding and Beta Holding Finance.')).toEqual([OWNER, STRANGER]);
  expect(ids('It is owned by MegaBeta Holdings.')).toEqual([]);
  expect(ids('Gamma Bank paid.')).toEqual([]);
  expect(ids('the tanker (IMO 9074729)')).toEqual(['c']);
  expect(ids('It is controlled by Ivan Ivanov.')).toEqual(['d']);
});

test('a hit inside a longer word gives no passage, and the richest passage comes first', () => {
  const index = indexOf([entity(OWNER, 'company', 'Beta Holding'), subject]);
  const hit = (text: string, at: number): Parameters<typeof passagesOf>[0][number] => ({
    document: 'doc_1',
    page: 1,
    title: 'A release',
    needle: 'alfa trading llc',
    at,
    text,
  });
  const { passages, known } = passagesOf(
    [
      hit('MegaAlfa Trading LLC paid.', 5),
      hit('Alfa Trading LLC paid.', 1),
      hit('Alfa Trading LLC is owned by Beta Holding.', 1),
    ],
    index,
    SUBJECT,
  );
  expect(passages.map((one) => one.text)).toEqual([
    'Alfa Trading LLC is owned by Beta Holding.',
    'Alfa Trading LLC paid.',
  ]);
  expect(known.map((one) => one.id)).toEqual([OWNER]);
});

test('code keeps a new relation between entities of the question', () => {
  const kept = item({ op: 'create_relation', type: 'owns', srcId: OWNER, dstId: SUBJECT });
  expect(screenLinks([kept], question)).toEqual({ items: [kept], dropped: {} });
});

test('code drops a new entity, an end outside the question and a relation of the record', () => {
  const { items, dropped } = screenLinks(
    [
      item({ op: 'create_entity', type: 'company', label: 'Delta' }),
      item({ op: 'create_relation', type: 'owns', srcId: STRANGER, dstId: SUBJECT }),
      item({ op: 'create_relation', type: 'owns', srcId: SUBJECT, dstId: SUBJECT }),
      item({ op: 'create_relation', type: 'operates', srcId: OWNER, dstId: SUBJECT }),
      item({ op: 'create_relation', type: 'unknown', srcId: OWNER, dstId: SUBJECT }),
      item({ op: 'create_relation', type: 'designated_by', srcId: OWNER, dstId: SUBJECT }),
      item({ op: 'create_relation', type: 'owns', srcId: OWNER, dstId: SUBJECT }, [
        { document: 'doc_2', page: 1, excerpt: 'x' },
      ]),
    ],
    question,
  );
  expect(items).toEqual([]);
  expect(dropped).toEqual({
    not_a_link_act: 1,
    end_outside_the_question: 2,
    relation_in_the_record: 1,
    unknown_type: 1,
    sanction_relation: 1,
    passage_outside_the_question: 1,
  });
});

test('code keeps only the new attribute values of the subject, and no private value of a person', () => {
  const attrs = (targetId: string, values: Record<string, { v: string }>): ScreenItem =>
    item({ op: 'update_attrs', targetKind: 'entity', targetId, attrs: values });
  const { items, dropped } = screenLinks(
    [
      attrs(SUBJECT, { tax_id: { v: '1' }, country: { v: 'RU' } }),
      attrs(SUBJECT, { tax_id: { v: '1' } }),
      attrs(OWNER, { country: { v: 'RU' } }),
    ],
    question,
  );
  expect(items.map((one) => ('attrs' in one.act ? one.act.attrs : null))).toEqual([
    { country: { v: 'RU' } },
  ]);
  expect(dropped).toEqual({ value_in_the_record: 1, end_outside_the_question: 1 });

  const person = { ...question, subject: entity(SUBJECT, 'person', 'IVANOV, Ivan') };
  expect(
    screenLinks([attrs(SUBJECT, { home_address: { v: 'x' }, passport_number: { v: 'y' } })], person)
      .dropped,
  ).toEqual({ private_value_of_a_person: 1 });
});
