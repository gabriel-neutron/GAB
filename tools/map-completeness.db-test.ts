// The door of a "nothing found" record, and the report over the real views (ADR 0040).

import { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { connectionString } from './db-runtime.ts';
import { filesOf, readReport, summaryOf } from './map-completeness.ts';
import { testRunDatabase } from './test-database.ts';

const database = testRunDatabase(process.env);
const app = new Client({ connectionString: connectionString('app', database) });
const research = new Client({ connectionString: connectionString('research', database) });
const read = new Client({ connectionString: connectionString('read', database) });

beforeAll(async () => {
  await Promise.all([app.connect(), research.connect(), read.connect()]);
});
afterAll(async () => {
  await Promise.all([app.end(), research.end(), read.end()]);
});

const RECORD = 'SELECT public.record_nothing_found($1, $2, $3, $4)';

const one = async (text: string): Promise<string> => {
  const { rows } = await app.query<{ id: string }>(text);
  const [row] = rows;
  if (row === undefined) throw new Error('the fixture holds no such row');
  return row.id;
};
const aField = () =>
  one(`SELECT e.id FROM api.entity e WHERE e.type = 'facility' AND e.geom IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM api.relation r
                         WHERE r.dst_id = e.id AND r.type IN ('owns', 'operates'))
        AND NOT EXISTS (SELECT 1 FROM api.search_record s WHERE s.entity_id = e.id)
       ORDER BY e.id LIMIT 1`);
const aDocument = () => one('SELECT document_id AS id FROM public.document_text LIMIT 1');

test('the research role records a search, and the report reads it', async () => {
  const [entity, document] = await Promise.all([aField(), aDocument()]);
  const open = async () => {
    const report = await readReport(app, '2026-11-30');
    return report.work.some((w) => w.item === 'operator' && w.entity === entity);
  };
  expect(await open()).toBe(true);
  await research.query(RECORD, [entity, 'operator', [document], 'searched the operator']);
  expect(await open()).toBe(false);
  const report = await readReport(app, '2026-11-30');
  expect(report.recordsHeld).toBe(true);
  expect(summaryOf(report).civilPoints).toBeGreaterThan(0);
  expect(Object.keys(filesOf(report))).toHaveLength(5);
});

test('the door refuses an item that does not fit, and an unread document', async () => {
  const [entity, document] = await Promise.all([aField(), aDocument()]);
  await expect(research.query(RECORD, [entity, 'parent', [document], null])).rejects.toThrow(
    'does not fit',
  );
  await expect(research.query(RECORD, [entity, 'operator', [], null])).rejects.toThrow(
    'names the documents',
  );
  await expect(research.query(RECORD, [entity, 'operator', ['absent'], null])).rejects.toThrow(
    'no stored text',
  );
});

const REGISTER_SEARCH = 'SELECT public.record_nothing_found($1, $2, $3, $4, $5, $6, $7, $8)';
const aCompany = () =>
  one(`SELECT e.id FROM api.entity e WHERE e.type = 'company'
        AND NOT EXISTS (SELECT 1 FROM api.relation r WHERE r.dst_id = e.id AND r.type = 'owns')
       ORDER BY e.id LIMIT 1`);

test('the door refuses a search of a register that is not whole (#1570)', async () => {
  const [company, field, document] = await Promise.all([aCompany(), aField(), aDocument()]);
  const record = (values: readonly unknown[]) => research.query(REGISTER_SEARCH, [...values]);
  const whole = [company, 'parent', [document], null, 'no_record', 'ru_egrul', '2026-12-01', 'X'];
  const without = (at: number, value: unknown = null) =>
    whole.map((held, index) => (index === at ? value : held));

  // Stop 4 or 5 with no register.
  await expect(record(without(5))).rejects.toThrow('names the register');
  await expect(record(without(4))).rejects.toThrow('states its case');
  await expect(record(without(6))).rejects.toThrow('states its case');
  await expect(record(without(7, ' '))).rejects.toThrow('states its case');
  await expect(record(without(4, 'hidden'))).rejects.toThrow('is not one of');
  await expect(record(without(5, 'my_register'))).rejects.toThrow('is not in the list');
  await expect(record(without(5, 'other'))).rejects.toThrow('the note names a register');
  await expect(record(without(6, '2999-01-01'))).rejects.toThrow('in the future');
  await expect(record(without(2, []))).rejects.toThrow('names the documents');
  await expect(
    record([field, 'operator', [document], null, 'no_record', 'ru_egrul', '2026-12-01', 'X']),
  ).rejects.toThrow('for the parent of a party');
});

test('the public read role reads no record', async () => {
  await expect(read.query('SELECT * FROM api.search_record')).rejects.toThrow('permission denied');
});
