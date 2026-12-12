import { readFile } from 'node:fs/promises';

import { readTablePage, tableOf } from '@gab/tools/table';
import { Client } from 'pg';

import { appAddress } from './address.ts';
import type { SubCommand } from './command.ts';
import { nameTableOf } from './loader/link.ts';
import type { Queryable } from './queryable.ts';

const USAGE =
  'Usage: pnpm worker name-table <document> <csv file> [--dry-run]. It stores a new edition of ' +
  'an approved name table as a new text set of the same document, and it prints the name of the ' +
  'set. The next load of a mapping that names the document reads the new edition. Add --dry-run ' +
  'to check the file and write nothing.';

// A candidate of the table is an entity of the record of the type company.
const ABSENT = `SELECT x.id FROM unnest($1::text[]) AS x(id)
  WHERE NOT EXISTS (SELECT 1 FROM api.entity e WHERE e.id::text = x.id AND e.type = 'company')`;

const PUT = 'SELECT public.put_document_text($1, $2::jsonb, $3)';

/** Stores the text as the newest text set of the document. It refuses a document whose newest
 * text is no name table, a text that is no name table, and a candidate that is no company of the
 * record. The counts are those of the names as a load reads them. */
export const storeNameTable = async (
  db: Queryable,
  document: string,
  text: string,
  dryRun = false,
): Promise<{
  readonly name: string;
  readonly rows: number;
  readonly counts: Record<string, number>;
}> => {
  // The document must hold a name table already, so a wrong identifier changes no other document.
  const held = await readTablePage(db, document, null);
  const before = nameTableOf(tableOf(held.text, held.format));
  const table = tableOf(text, held.format);
  const named = nameTableOf(table);
  // A cut file would make the load create each name that it lost as a new company.
  const lost = [...before.keys()].filter((key) => !named.has(key));
  if (lost.length > 0)
    throw new Error(`the new edition lacks names of the held edition: ${lost.join(', ')}`);
  const ends = [...named.values()];
  const candidates = ends.flatMap((end) => (end.kind === 'candidate' ? [end.entity] : []));
  const { rows: absent } = await db.query(ABSENT, [[...new Set(candidates)]]);
  if (absent.length > 0)
    throw new Error(
      'these values of dossier_entity_id are no company of the record: ' +
        absent.map((row) => (row as { id: string }).id).join(', '),
    );
  // The name says the instant, so each edition gets its own set.
  const name = `name-table|${new Date().toISOString().slice(0, 19)}Z`;
  if (!dryRun) await db.query(PUT, [document, JSON.stringify([text]), name]);
  const counts: Record<string, number> = { sure: 0, candidate: 0, new: 0, open: 0 };
  for (const end of ends) counts[end.kind] = (counts[end.kind] ?? 0) + 1;
  return { name, rows: table.rows.length, counts };
};

/** Stores one edition of a name table. It gives 1 when the edition is refused, and 2 for a usage
 * fault. */
export const nameTableCommand: SubCommand = async (args) => {
  const dryRun = args.includes('--dry-run');
  const [document, file, ...rest] = args.filter((arg) => arg !== '--dry-run');
  if (document === undefined || file === undefined || rest.length > 0) {
    console.error(USAGE);
    return 2;
  }
  const client = new Client({ connectionString: appAddress() });
  await client.connect();
  try {
    const made = await storeNameTable(client, document, await readFile(file, 'utf8'), dryRun);
    console.log(
      `${dryRun ? 'counted' : 'stored'} the text set ${made.name} of ${document}: ` +
        `${String(made.rows)} rows, ` +
        Object.entries(made.counts)
          .map(([kind, count]) => `${kind} ${String(count)}`)
          .join(', '),
    );
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The name table was not stored.');
    return 1;
  } finally {
    await client.end();
  }
};
