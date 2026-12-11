// The read of the status check over the real views (#1571).

import { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';

import { connectionString } from './db-runtime.ts';
import { checkStatuses } from './designation-status-rules.ts';
import { designationsInScope, readDatabase } from './designation-status.ts';
import { testRunDatabase } from './test-database.ts';

const app = new Client({ connectionString: connectionString('app', testRunDatabase(process.env)) });

beforeAll(async () => {
  await app.connect();
});
afterAll(async () => {
  await app.end();
});

test('the check reads each designation and each ownership relation of the record', async () => {
  const ids = async (type: string): Promise<string[]> => {
    const { rows } = await app.query<{ id: string }>(
      `SELECT id FROM api.relation
        WHERE type = $1 AND src_kind = 'entity' AND dst_kind = 'entity' ORDER BY id`,
      [type],
    );
    return rows.map((one) => one.id);
  };
  const [designations, owns] = await Promise.all([ids('designated_by'), ids('owns')]);
  // The fixture must hold one of the two, or this test reads nothing.
  expect(designations.length + owns.length).toBeGreaterThan(0);
  const record = await readDatabase(app);
  expect(record.designations.map((one) => one.relation).sort()).toEqual(designations);
  expect(record.owns).toHaveLength(owns.length);
  // No status is in a new record, so each designation of a scope is a finding.
  const scope = designationsInScope(
    record,
    record.designations.map((one) => one.party),
    '2026-12-11',
  );
  const { counts } = checkStatuses(scope, {}, '2026-12-11');
  expect(counts.noStatus).toBe(designations.length);
  expect(counts.agree).toBe(0);
});
