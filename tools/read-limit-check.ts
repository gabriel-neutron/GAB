// The check of the public reads on the size of the record (#1532). A test database is small, so no
// test sees a read that grows past the time limit. This reads each view the public read role may
// select, as that role, and changes nothing. Run it on the record before a data release.

import { probe } from './probe.ts';

// The app reads the waiting acts only. It reads the history one act at a time.
const ASKED: Readonly<Record<string, string>> = { proposal: "WHERE status = 'pending'" };

// The role stops a read at 5s. A read above this value is near that limit: correct it now.
const NEAR_LIMIT_MS = 4000;

const VIEWS = `SELECT c.relname AS name FROM pg_catalog.pg_class c
   WHERE c.relnamespace = 'api'::regnamespace AND c.relkind = 'v'
     AND has_table_privilege(c.oid, 'SELECT')
   ORDER BY 1`;

await probe('read', async (ask) => {
  for (const row of await ask(VIEWS)) {
    const { name } = row as { name: string };
    const start = performance.now();
    let fault = '';
    try {
      await ask(`SELECT * FROM api."${name}" ${ASKED[name] ?? ''}`);
    } catch (error) {
      fault = error instanceof Error ? error.message : String(error);
    }
    const took = Math.round(performance.now() - start);
    const bad = fault !== '' || took > NEAR_LIMIT_MS;
    if (bad) process.exitCode = 1;
    console.log(`${bad ? 'FAIL' : 'ok  '}  ${name}  ${took} ms  ${fault}`);
  }
});
