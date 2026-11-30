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

test('the public read role reads no record', async () => {
  await expect(read.query('SELECT * FROM api.search_record')).rejects.toThrow('permission denied');
});
