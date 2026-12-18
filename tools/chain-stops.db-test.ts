// The measure of the ownership chains over the real views (#1570).

import { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { filesOf, readMeasure, summaryOf } from './chain-stops.ts';
import { connectionString } from './db-runtime.ts';
import { testRunDatabase } from './test-database.ts';

const database = testRunDatabase(process.env);
const app = new Client({ connectionString: connectionString('app', database) });
const research = new Client({ connectionString: connectionString('research', database) });

beforeAll(async () => {
  await Promise.all([app.connect(), research.connect()]);
});
afterAll(async () => {
  await Promise.all([app.end(), research.end()]);
});

const ids = async (text: string): Promise<string[]> =>
  (await app.query<{ id: string }>(text)).rows.map((row) => row.id);

test('a search of a register moves a chain from stop 6 to stop 4, and the lines sum', async () => {
  const [company] = await ids(
    `SELECT e.id FROM api.entity e WHERE e.type = 'company'
      AND NOT EXISTS (SELECT 1 FROM api.relation r WHERE r.dst_id = e.id AND r.type = 'owns')
      AND NOT EXISTS (SELECT 1 FROM api.search_record s
                       WHERE s.entity_id = e.id AND s.register_case IS NOT NULL)
     ORDER BY e.id DESC LIMIT 1`,
  );
  if (company === undefined) throw new Error('the fixture holds no company with no owner');
  const [document] = await ids('SELECT document_id AS id FROM public.document_text LIMIT 1');
  const watched = [
    ...(await ids('SELECT id FROM api.entity ORDER BY id')).map((id) => ({
      id,
      layer: 'Pay' as const,
    })),
    { id: '00000000-0000-4000-8000-000000000000', layer: 'Fight' as const },
  ];
  const read = async () => {
    const measure = await readMeasure(app, watched, '2026-12-11');
    return { stop: measure.result.entities.find((one) => one.id === company)?.stop, measure };
  };

  expect((await read()).stop).toBe(6);
  // A search of the held documents only is no search of a register.
  await research.query('SELECT public.record_nothing_found($1, $2, $3, $4)', [
    company,
    'parent',
    [document],
    null,
  ]);
  expect((await read()).stop).toBe(6);
  await research.query('SELECT public.record_nothing_found($1, $2, $3, $4, $5, $6, $7, $8)', [
    company,
    'parent',
    [document],
    null,
    'not_published',
    'ru_egrul',
    '2026-12-01',
    'the name of the company',
  ]);
  const { stop, measure } = await read();
  expect(stop).toBe(4);

  const summary = summaryOf(measure, 'a release', '2026-12-11T00:00:00.000Z');
  expect(summary.entitiesUnderWatch).toBe(watched.length);
  expect(Object.values(summary.byEntity).reduce((sum, one) => sum + one, 0)).toBe(watched.length);
  expect(summary.byEntity['notInTheDatabase']).toBe(1);
  expect(summary.registerSearchesInTheRecord).toBeGreaterThan(0);
  expect(summary.steps.total).toBeGreaterThan(0);
  expect(Object.keys(filesOf(measure.result, measure.readDays))).toStrictEqual([
    'entities.csv',
    'chains.csv',
    'steps.csv',
  ]);
});
