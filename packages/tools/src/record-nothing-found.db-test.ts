// The tool of a search with no result against the disposable database as gabriel_research
// (#1570, ADR 0040). Each call runs inside a transaction that rolls back.

import { expect, test } from 'vitest';
import { z } from 'zod';

import { rolledBack, type Ask } from '../../../tools/probe.ts';
import { REGISTER_CASES, REGISTERS, recordNothingFound } from './record-nothing-found.ts';
import { callTool, type Session } from './tool.ts';

const sessionOf = (ask: Ask): Session => ({
  query: async (statement, values) => ({ rows: await ask(statement, values) }),
});

const one = async (ask: Ask, text: string): Promise<string> => {
  const [row] = z.array(z.object({ id: z.string() })).parse(await ask(text, []));
  if (row === undefined) throw new Error('the fixture holds no such row');
  return row.id;
};
const aCompany = (ask: Ask) =>
  one(ask, `SELECT id::text AS id FROM api.entity WHERE type = 'company' ORDER BY id LIMIT 1`);
const aDocument = (ask: Ask) =>
  one(ask, 'SELECT document_id::text AS id FROM public.document_text LIMIT 1');

const held = z.array(
  z.object({ register_case: z.string(), register: z.string(), day: z.string(), query: z.string() }),
);

test('each register and each case of the tool passes the door of the database', async () => {
  await rolledBack('research', async (ask) => {
    const [entityId, document] = [await aCompany(ask), await aDocument(ask)];
    for (const register of REGISTERS)
      for (const kind of REGISTER_CASES)
        expect(
          await callTool(recordNothingFound, sessionOf(ask), {
            entityId,
            item: 'parent',
            documents: [document],
            note: 'the register of this country',
            registerSearch: {
              case: kind,
              register,
              searchedOn: '2026-12-01',
              query: ' 1027700000000 ',
            },
          }),
        ).toMatchObject({ ok: true });
    const rows = held.parse(
      await ask(
        `SELECT DISTINCT register_case, register, searched_on::text AS day, query
           FROM api.search_record WHERE entity_id = $1 AND register_case IS NOT NULL`,
        [entityId],
      ),
    );
    expect(rows).toHaveLength(REGISTERS.length * REGISTER_CASES.length);
    expect(new Set(rows.map((row) => `${row.day} ${row.query}`))).toStrictEqual(
      new Set(['2026-12-01 1027700000000']),
    );
  });
});

test('a search of a register with no register, or with a wrong item, is refused', async () => {
  await rolledBack('research', async (ask) => {
    const [entityId, document] = [await aCompany(ask), await aDocument(ask)];
    const call = (registerSearch: unknown, item = 'parent') =>
      callTool(recordNothingFound, sessionOf(ask), {
        entityId,
        item,
        documents: [document],
        registerSearch,
      });
    const whole = { case: 'no_record', register: 'ru_egrul', searchedOn: '2026-12-01', query: 'X' };
    // The input refuses these before the database.
    expect(await call({ ...whole, register: undefined })).toMatchObject({ ok: false });
    expect(await call({ ...whole, register: 'a register' })).toMatchObject({ ok: false });
    expect(await call({ ...whole, searchedOn: 'yesterday' })).toMatchObject({ ok: false });
    expect(await call({ ...whole, query: ' ' })).toMatchObject({ ok: false });
    // The door refuses this one, and its words reach the caller.
    expect(await call({ ...whole, register: 'other' })).toStrictEqual({
      ok: false,
      refusal: 'the note names a register that the list does not hold',
    });
  });
});
