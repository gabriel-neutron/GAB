// An MCP client talks to the server in the same process. The pool is a fake, so the test proves
// the list and the dispatch and reaches no database. Only the test of a lost connection uses a real
// pool, on a local socket that acts as a database.

import { createServer as createNetServer } from 'node:net';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CATALOGUE } from '@gab/tools/catalogue';
import type { Reach } from '@gab/tools/tool';
import { expect, onTestFinished, test } from 'vitest';
import { z } from 'zod';

import { openPool } from './pool.ts';
import { createServer, type SessionPool } from './server.ts';

interface Seen {
  readonly texts: string[];
  released: number;
}

const fakePool = (
  answer: (text: string) => readonly unknown[],
): { pool: SessionPool; seen: Seen } => {
  const seen: Seen = { texts: [], released: 0 };
  const pool: SessionPool = {
    connect: () =>
      Promise.resolve({
        query: (text: string) => {
          seen.texts.push(text);
          return Promise.resolve({ rows: answer(text) });
        },
        release: () => {
          seen.released += 1;
        },
      }),
  };
  return { pool, seen };
};

const connected = async (pool: SessionPool, reach?: Reach): Promise<Client> => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(pool, reach).connect(serverSide);
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
};

const textOf = (result: unknown): string => {
  const parsed = z
    .object({ content: z.array(z.object({ type: z.literal('text'), text: z.string() })) })
    .parse(result);
  return parsed.content.map((part) => part.text).join('');
};

const isErrorOf = (result: unknown): boolean =>
  z.object({ isError: z.boolean().optional() }).parse(result).isError === true;

const SEARCH = { name: 'search_graph', arguments: { query: 'Regulation' } };

// The bytes of the protocol that tell a client the login is complete: AuthenticationOk, then
// ReadyForQuery.
const LOGIN_DONE = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49]);

test('a lost connection fails that one call, and the server stays up', async () => {
  // A database that accepts each login and drops the socket at the first statement.
  const database = createNetServer((socket) => {
    socket.once('data', () => {
      socket.write(LOGIN_DONE);
      socket.once('data', () => {
        socket.destroy();
      });
    });
  });
  await new Promise<void>((done) => {
    database.listen(0, '127.0.0.1', done);
  });
  onTestFinished(() => {
    database.close();
  });
  const { port } = z.object({ port: z.number() }).parse(database.address());
  const pool = openPool({
    connectionString: `postgresql://test:test@127.0.0.1:${String(port)}/test`,
  });
  onTestFinished(() => pool.end());
  const client = await connected(pool);
  for (const call of [1, 2]) {
    const result = await client.callTool(SEARCH);
    expect(isErrorOf(result), `call ${String(call)}`).toBe(true);
    expect(textOf(result)).toContain('a connection of the server stopped');
  }
});

// A connection that stops between two statements, as in a slow fetch: the next statement fails.
test('a statement on a client that lost its connection gives the same sentence', async () => {
  const dead: SessionPool = {
    connect: () =>
      Promise.resolve({
        query: () =>
          Promise.reject(
            new Error('Client has encountered a connection error and is not queryable'),
          ),
        release: () => undefined,
      }),
  };
  const result = await (await connected(dead)).callTool(SEARCH);
  expect(textOf(result)).toContain('a connection of the server stopped');
});

test('the server names the version of its code, and its instructions name it too', async () => {
  const client = await connected(fakePool(() => []).pool);
  const version = client.getServerVersion()?.version ?? '';
  expect(version).not.toBe('');
  expect(client.getInstructions()).toBe(
    `This gab server runs the code version ${version} (a git commit, or the package version when no git checkout is there).`,
  );
});

test('each tool of the catalogue is listed once, flat, with a read or write hint', async () => {
  const client = await connected(fakePool(() => []).pool);
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toStrictEqual(
    CATALOGUE.map((tool) => tool.name).sort(),
  );
  for (const listed of tools) {
    expect(listed.inputSchema.type).toBe('object');
    expect(listed.inputSchema).not.toHaveProperty('oneOf');
    expect(listed.inputSchema).not.toHaveProperty('anyOf');
    expect(listed.inputSchema).not.toHaveProperty('$schema');
    expect(typeof listed.annotations?.readOnlyHint).toBe('boolean');
    if (listed.annotations?.readOnlyHint === false)
      expect(listed.annotations.destructiveHint).toBe(false);
  }
});

// The list of the tools, each with its hint: a read, or a write that the client asks before it
// runs. A change of the list shows in the diff.
test('the tool list, in the order of the surface, with the hint of each tool', async () => {
  const client = await connected(fakePool(() => []).pool);
  const listed = (await client.listTools()).tools.map(
    (tool) => `${tool.name}: ${tool.annotations?.readOnlyHint === true ? 'read' : 'write'}`,
  );
  expect(listed).toMatchInlineSnapshot(`
    [
      "search_graph: read",
      "read_entity: read",
      "neighbourhood: read",
      "list_vocabulary: read",
      "list_entities: read",
      "read_duplicate_identifiers: read",
      "read_event_pairs: read",
      "list_proposals: read",
      "find_document: read",
      "document_text: read",
      "find_line: read",
      "search_passages: read",
      "file_schema_sample: read",
      "job_status: read",
      "read_doubts: read",
      "read_waiting: read",
      "read_unit: read",
      "read_groups: read",
      "read_group: read",
      "read_decided: read",
      "read_leads: read",
      "web_search: read",
      "news_search: read",
      "read_page: read",
      "archive_snapshot: write",
      "fetch_document: write",
      "store_saved_file: write",
      "telegram_channel: write",
      "ofac_sdn: write",
      "uk_sanctions_list: write",
      "site_image: write",
      "sentinel2_pairs: write",
      "eu_act: write",
      "gleif_lookup: write",
      "companies_house: write",
      "wikidata_ids: write",
      "sanctions_match: write",
      "vessel_events: write",
      "gfw_port_visits: write",
      "gfw_presence_grid: write",
      "firms_detections: write",
      "comtrade_data: write",
      "egrul_extract: write",
      "enqueue_extract: write",
      "enqueue_mapping: write",
      "start_lead: write",
      "record_nothing_found: write",
      "propose: write",
      "promote_unit: write",
      "reject_unit: write",
      "reject_relation: write",
      "join_unit: write",
      "promote_clean_proposals: write",
      "remove_act: write",
      "join_entities: write",
      "remove_value: write",
      "rename_entity: write",
      "remove_source: write",
      "retitle_document: write",
      "retype_entity: write",
      "declare_issuer_report: write",
    ]
  `);
});

test('no input asks for a value that only the runner knows', async () => {
  const client = await connected(fakePool(() => []).pool);
  const text = JSON.stringify((await client.listTools()).tools.map((tool) => tool.inputSchema));
  // The input "render" of fetch_document is a choice of the research AI: it asks for the
  // render of a page that holds some text. The threshold of the automatic render stays hidden.
  for (const word of ['modelCallId', 'callId', 'idempotency', 'renderBelow'])
    expect(text).not.toContain(word);
});

test('an input that the tool refuses names the field and how to write it', async () => {
  const { pool, seen } = fakePool(() => []);
  const client = await connected(pool);
  const result = await client.callTool({
    name: 'propose',
    arguments: {
      items: [
        {
          ref: 'nayara',
          act: { op: 'create_entity', type: 'vessel', label: 'Nayara', attrs: { imo: '9074729' } },
          originator: 'The port authority',
          modality: 'asserts',
          evidence: [{ document: 'doc_0123456789ab', page: 1, excerpt: 'the tanker Nayara' }],
        },
      ],
    },
  });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toMatch(/^items\.0\.act\.attrs\.imo: /u);
  expect(textOf(result)).toContain('{"imo": {"v": "9074729"}}');
  expect(seen.texts).toStrictEqual([]);
  expect(seen.released).toBe(1);
});

test('an input field that the tool does not declare is refused by its name', async () => {
  const client = await connected(fakePool(() => []).pool);
  const result = await client.callTool({
    name: 'fetch_document',
    arguments: { url: 'https://example.org/', renderBelow: 0 },
  });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toContain('renderBelow');
});

test('an unknown tool comes back as a tool error', async () => {
  const client = await connected(fakePool(() => []).pool);
  const result = await client.callTool({ name: 'lookup_entity', arguments: {} });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toContain('lookup_entity');
});

const HIDDEN = [
  ['28P01', 'password authentication failed for user "gabriel_app" at db.example.org'],
  ['08006', 'connection to db.example.org:5432 failed'],
  ['42501', 'permission denied for function promote_unit'],
] as const;

for (const [code, message] of HIDDEN)
  test(`a fault of class ${code.slice(0, 2)} returns its code and never its message`, async () => {
    const { pool, seen } = fakePool(() => {
      throw Object.assign(new Error(message), { code });
    });
    const client = await connected(pool);
    const result = await client.callTool(SEARCH);
    expect(isErrorOf(result)).toBe(true);
    expect(textOf(result)).toBe(`the database refused the call (SQLSTATE ${code})`);
    expect(seen.released).toBe(1);
  });

test('a connection that does not open names no host', async () => {
  const pool: SessionPool = {
    connect: () => Promise.reject(new Error('connect ECONNREFUSED db.example.org:5432')),
  };
  const client = await connected(pool);
  const result = await client.callTool(SEARCH);
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toContain('the server failed the call');
});

test('a fault that is not of the database is not called a refusal of the database', async () => {
  const { pool, seen } = fakePool(() => {
    throw new URIError('URI malformed');
  });
  const client = await connected(pool);
  const result = await client.callTool(SEARCH);
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toBe(
    'the server failed the call, and the operator reads the fault in its log',
  );
  expect(textOf(result)).not.toContain('database');
  expect(textOf(result)).not.toContain('URI');
  expect(seen.released).toBe(1);
});

for (const code of ['22023', '23503', 'P0001'])
  test(`a refusal of class ${code.slice(0, 2)} gives the reason and the field`, async () => {
    const { pool } = fakePool(() => {
      throw Object.assign(new Error('document doc_absent does not exist'), {
        code,
        hint: 'document',
      });
    });
    const client = await connected(pool);
    const result = await client.callTool({
      name: 'job_status',
      arguments: { document: 'doc_absent' },
    });
    expect(isErrorOf(result)).toBe(true);
    expect(textOf(result)).toBe(
      'the record refused the call: document: document doc_absent does not exist',
    );
  });

test('a good call returns the output of the tool as text', async () => {
  const client = await connected(fakePool(() => []).pool);
  const result = await client.callTool(SEARCH);
  expect(isErrorOf(result)).toBe(false);
  expect(JSON.parse(textOf(result))).toStrictEqual({ entities: [] });
});

test('fetch_document runs with the reach that the server was given', async () => {
  const { pool, seen } = fakePool(() => []);
  const puts: unknown[] = [];
  const client = await connected(pool, {
    store: {
      put: (object) => {
        puts.push(object);
        return Promise.resolve(object.key);
      },
    },
    now: () => new Date('2026-10-05T10:00:00Z'),
  });
  const result = await client.callTool({
    name: 'fetch_document',
    arguments: { url: 'http://127.0.0.1/' },
  });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toMatch(/127\.0\.0\.1.*refused/u);
  expect(seen.texts).toStrictEqual([]);
  expect(puts).toStrictEqual([]);
});

test('two sessions that upload parts of the same page do not mix their parts', async () => {
  const reach: Reach = {
    store: { put: (object) => Promise.resolve(object.key) },
    now: () => new Date(),
  };
  const first = await connected(fakePool(() => []).pool, reach);
  const second = await connected(fakePool(() => []).pool, reach);
  const part = (part: number, parts: number) => ({
    name: 'store_saved_file',
    arguments: {
      url: 'https://example.org/a.pdf',
      content: Buffer.from(`part ${String(part)}`).toString('base64'),
      type: 'application/pdf',
      sha256: '0'.repeat(64),
      part,
      parts,
    },
  });
  await first.callTool(part(1, 3));
  await second.callTool(part(1, 2));
  const result = await first.callTool(part(2, 3));
  expect(textOf(result)).toContain('"status":"waiting"');
  expect(isErrorOf(result)).toBe(false);
});

test('with no reach, fetch_document refuses and names the object store', async () => {
  const client = await connected(fakePool(() => []).pool);
  const result = await client.callTool({
    name: 'fetch_document',
    arguments: { url: 'https://example.org/' },
  });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toContain('object store');
});

test('web_search runs with the web that the server was given', async () => {
  const { pool, seen } = fakePool(() => []);
  const asked: string[] = [];
  const client = await connected(pool, {
    now: () => new Date('2026-10-05T10:00:00Z'),
    web: {
      searxngUrl: 'http://127.0.0.1:8888',
      get: (url) => {
        asked.push(url);
        return Promise.resolve({
          status: 200,
          headers: {},
          body: JSON.stringify({
            results: [{ title: 'A', url: 'https://example.org/a', content: 'b', engine: 'bing' }],
          }),
        });
      },
    },
  });
  const result = await client.callTool({ name: 'web_search', arguments: { query: 'Nayara' } });
  expect(isErrorOf(result)).toBe(false);
  expect(JSON.parse(textOf(result))).toMatchObject({
    results: [{ title: 'A', url: 'https://example.org/a', snippet: 'b', engine: 'bing' }],
    source: 'searxng',
  });
  expect(asked).toHaveLength(1);
  expect(seen.texts).toStrictEqual([]);
});

test('with no reach, web_search refuses and names the web', async () => {
  const client = await connected(fakePool(() => []).pool);
  const result = await client.callTool({ name: 'web_search', arguments: { query: 'Nayara' } });
  expect(isErrorOf(result)).toBe(true);
  expect(textOf(result)).toContain('web');
});
