import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { APP_SEGMENTS } from './pages.ts';
import worker, { toHtml, tuned } from './worker.ts';

const MANIFEST = {
  version: '1',
  date: '2026-01-01',
  contacts: { reportError: 'mailto:a@example.org' },
  files: [{ path: 'entities.csv' }],
};

const env = {
  ASSETS: {
    fetch: (request: Request): Promise<Response> => {
      const path = new URL(request.url).pathname;
      if (path === '/release/manifest.json') return Promise.resolve(Response.json(MANIFEST));
      return Promise.resolve(
        new Response('<html lang="en"><head></head><body><div id="root"></div></body></html>', {
          headers: { 'content-type': 'text/html' },
        }),
      );
    },
  },
};

const get = (path: string, headers: Record<string, string> = {}): Promise<Response> =>
  worker.fetch(new Request(`https://example.org${path}`, { headers }), env);

describe('the application pages', () => {
  it('match the files under src/routes', () => {
    const found = new Set(
      readdirSync(join(import.meta.dirname, '../../src/routes'))
        .map((name) => name.split('.')[0] ?? '')
        .filter((name) => name !== '__root' && name !== 'index'),
    );
    expect([...found].sort()).toEqual([...APP_SEGMENTS].sort());
  });
});

describe('the edge worker', () => {
  it('answers 404 with a markdown body for an unknown address', async () => {
    const response = await get('/nothing-here');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('# 404');
  });

  it('answers HTML to an AI agent that asks for HTML, and markdown when it accepts any', async () => {
    const asked = await get('/', { 'user-agent': 'Claude-User', accept: 'text/html' });
    expect(asked.headers.get('content-type')).toContain('text/html');
    const any = await get('/', { 'user-agent': 'Claude-User', accept: '*/*' });
    expect(any.headers.get('content-type')).toContain('text/markdown');
  });

  it('answers markdown for a page when the request asks for it', async () => {
    const response = await get('/', { accept: 'text/markdown' });
    expect(response.headers.get('content-type')).toContain('text/markdown');
    expect(response.headers.get('vary')).toContain('Accept');
    expect((await response.text()).length).toBeGreaterThan(200);
  });

  it('gives /about to the application, and /about.md to the static page', async () => {
    expect(await (await get('/about')).text()).toContain('<div id="root"></div>');
    expect(await (await get('/about.md')).text()).toContain('# About the GAB dataset');
  });

  it('adds the Link header and the page head to the shell', async () => {
    const response = await get('/');
    expect(response.headers.get('link')).toContain('rel="sitemap"');
    const html = await response.text();
    expect(html).toContain('application/ld+json');
    expect(html).toContain('<div id="root"></div>');
  });

  it('serves a valid skills index and the catalog', async () => {
    const index = (await (await get('/.well-known/agent-skills/index.json')).json()) as {
      skills: { digest: string }[];
    };
    expect(index.skills[0]?.digest).toMatch(/^sha256:[0-9a-f]{64}$/u);
    const catalog = (await (await get('/.well-known/ai-catalog.json')).json()) as {
      entries: { trustManifests: { contributor: string }[] }[];
    };
    expect(catalog.entries.length).toBeGreaterThan(0);
    for (const entry of catalog.entries)
      expect(entry.trustManifests[0]?.contributor).toBe('did:web:example.org');
  });

  it('answers 404, not an error, for a name from Object.prototype', async () => {
    expect((await get('/constructor')).status).toBe(404);
    expect((await get('/.well-known/agent-skills/constructor/SKILL.md')).status).toBe(404);
  });

  it('serves the markdown twin of an application page', async () => {
    const response = await get('/nodes.md');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/markdown');
  });

  it('answers a missing file with a JSON body', async () => {
    const response = await get('/release/nope.csv');
    expect(response.status).toBe(404);
    expect(((await response.json()) as { error: string }).error).toContain('nope.csv');
  });

  it('copies the noindex header of the host to a generated response', async () => {
    const closed = {
      ASSETS: {
        fetch: (): Promise<Response> =>
          Promise.resolve(new Response('x', { headers: { 'x-robots-tag': 'noindex' } })),
      },
    };
    const response = await worker.fetch(new Request('https://example.org/llms.txt'), closed);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
  });

  it('copies the noindex header of the host to every answer it makes', async () => {
    const closed = {
      ASSETS: {
        fetch: (request: Request): Promise<Response> => {
          const path = new URL(request.url).pathname;
          if (path === '/favicon.svg') {
            return Promise.resolve(new Response('x', { headers: { 'x-robots-tag': 'noindex' } }));
          }
          return env.ASSETS.fetch(request);
        },
      },
    };
    const ask = (path: string, headers: Record<string, string> = {}): Promise<Response> =>
      worker.fetch(new Request(`https://example.org${path}`, { headers }), closed);
    for (const response of [
      await ask('/', { accept: 'text/markdown' }),
      await ask('/?mode=agent'),
      await ask('/api/v1/files'),
    ]) {
      expect(response.headers.get('x-robots-tag')).toBe('noindex');
    }
  });

  it('forbids framing and sniffing on every answer', async () => {
    for (const response of [await get('/'), await get('/llms.txt'), await get('/nothing-here')]) {
      expect(response.headers.get('x-frame-options')).toBe('DENY');
      expect(response.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    }
  });

  it('names the licence of each row on the pricing page', async () => {
    const text = await (await get('/pricing.md')).text();
    expect(text).toContain('CC-BY-NC 4.0 is not for a commercial use');
    expect(text).not.toContain('including for a commercial use');
  });

  it('serves the crawl files', async () => {
    expect(await (await get('/robots.txt')).text()).toContain(
      'Sitemap: https://example.org/sitemap.xml',
    );
    expect(await (await get('/sitemap.xml')).text()).toContain('<urlset');
  });
});

describe('toHtml', () => {
  it('escapes markup and keeps links', () => {
    expect(toHtml('<b> [a](b)')).toBe('<p>&lt;b&gt; <a href="b">a</a></p>');
  });
});

describe('the MCP server and the versioned list', () => {
  const rpc = (method: string, params?: object): Promise<Response> =>
    worker.fetch(
      new Request('https://example.org/mcp', {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
      env,
    );

  it('lists the tools and calls one', async () => {
    const list = (await (await rpc('tools/list')).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(list.result.tools.map((tool) => tool.name)).toContain('cite');
    const call = (await (
      await rpc('tools/call', { name: 'get_file_url', arguments: { file: 'entities.csv' } })
    ).json()) as { result: { structuredContent: { url: string } } };
    expect(call.result.structuredContent.url).toBe('https://example.org/release/entities.csv');
  });

  it('reports a tool fault as an error result, not a crash', async () => {
    const call = (await (
      await rpc('tools/call', { name: 'get_file_url', arguments: { file: 'nope' } })
    ).json()) as { result: { isError: boolean } };
    expect(call.result.isError).toBe(true);
    expect(
      ((await (await rpc('constructor')).json()) as { error: { code: number } }).error.code,
    ).toBe(-32601);
  });

  it('pages the file list and refuses a bad parameter with a JSON error', async () => {
    const page = (await (await get('/api/v1/files?limit=1')).json()) as {
      data: unknown[];
      next: string | null;
    };
    expect(page.data).toHaveLength(1);
    expect(page.next).toBeNull();
    const bad = await get('/api/v1/files?limit=0');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code: string }).code).toBe('invalid_parameter');
    expect(bad.headers.get('content-type')).toContain('application/problem+json');
    expect(bad.headers.get('ratelimit-policy')).toContain('q=120');
  });

  it('serves the server card', async () => {
    const card = (await (await get('/.well-known/mcp/server-card.json')).json()) as {
      remotes: { url: string }[];
      icons: { src: string }[];
    };
    expect(card.remotes[0]?.url).toBe('https://example.org/mcp');
    expect(card.icons[0]?.src).toBe('https://example.org/icon-512.png');
  });

  it('serves the page of the MCP server to a browser and 405 to a client', async () => {
    const page = await worker.fetch(
      new Request('https://example.org/mcp', { headers: { accept: 'text/html' } }),
      env,
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('get_release_manifest');
    expect((await worker.fetch(new Request('https://example.org/mcp'), env)).status).toBe(200);
    const client = new Request('https://example.org/mcp', {
      headers: { accept: 'application/json, text/event-stream' },
    });
    expect((await worker.fetch(client, env)).status).toBe(405);
  });
});

describe('the output schemas of the MCP tools', () => {
  it('gives each tool result every member its outputSchema requires', async () => {
    const call = async (method: string, params: object = {}): Promise<unknown> =>
      (
        (await (
          await worker.fetch(
            new Request('https://example.org/mcp', {
              method: 'POST',
              body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
            }),
            env,
          )
        ).json()) as { result: unknown }
      ).result;
    const { tools } = (await call('tools/list')) as {
      tools: { name: string; outputSchema: { required: string[] } }[];
    };
    const args: Record<string, object> = {
      get_file_url: { file: 'entities.csv' },
      cite: { kind: 'dataset' },
    };
    for (const tool of tools) {
      const result = (await call('tools/call', {
        name: tool.name,
        arguments: args[tool.name] ?? {},
      })) as { structuredContent?: Record<string, unknown> };
      expect(Object.keys(result.structuredContent ?? {}).sort()).toEqual(
        [...tool.outputSchema.required].sort(),
      );
    }
  });
});

describe('the faults of the MCP server', () => {
  const post = (body: string): Promise<Response> =>
    worker.fetch(new Request('https://example.org/mcp', { method: 'POST', body }), env);

  it('answers a body that is no JSON with -32700', async () => {
    const answer = (await (await post('{nope')).json()) as { error: { code: number } };
    expect(answer.error.code).toBe(-32700);
  });

  it('answers an unknown tool with -32602 and refuses a large body', async () => {
    const call = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'nope' },
    });
    expect(((await (await post(call)).json()) as { error: { code: number } }).error.code).toBe(
      -32602,
    );
    expect((await post('x'.repeat(70_000))).status).toBe(413);
  });

  it('cites a claim identifier that holds a slash, encoded', async () => {
    const call = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'cite', arguments: { kind: 'claim', identifier: '0a1f/valid to' } },
    });
    const answer = (await (await post(call)).json()) as {
      result: { structuredContent: { address: string } };
    };
    expect(answer.result.structuredContent.address).toBe(
      'https://example.org/claim/0a1f/valid%20to',
    );
  });

  it('prints no mail address in the contact page or the structured data', async () => {
    const page = await (await get('/contact.md')).text();
    const home = await (await get('/', { accept: 'text/html' })).text();
    expect(page).not.toContain('a@example.org');
    expect(home).not.toContain('a@example.org');
  });

  it('serves the corrections page with the policy, the version log and the rights', async () => {
    const page = await (await get('/corrections.md')).text();
    expect(page).toContain('## What happens');
    expect(page).toContain('- Version 1.0, 30 November 2026:');
    expect(page).toContain('Figure 8 is not under CC BY 4.0');
    expect(page).not.toContain('a@example.org');
    expect(page).not.toMatch(/right of reply/iu);
    const html = await (await get('/corrections', { accept: 'text/html' })).text();
    expect(html).toContain('<title>Corrections · GAB dataset</title>');
  });

  it('gives the legal basis and the rights of a named person on the privacy page', async () => {
    const page = await (await get('/privacy.md')).text();
    expect(page).toContain('Article 6(1)(f) of the GDPR');
    expect(page).toContain('under a pseudonym');
    expect(page).toContain('https://example.org/corrections');
  });

  it('links the corrections page and offers no right of reply on any page for readers', async () => {
    for (const path of ['/index.md', '/llms.txt', '/about.md']) {
      expect(await (await get(path)).text()).toContain('https://example.org/corrections');
    }
    for (const path of ['/contact.md', '/privacy.md', '/corrections.md', '/llms.txt']) {
      expect(await (await get(path)).text()).not.toMatch(/right of reply/iu);
    }
  });

  it('answers 503, not an empty list, when the manifest cannot be read', async () => {
    const broken = {
      ASSETS: { fetch: (): Promise<Response> => Promise.resolve(new Response('x')) },
    };
    const response = await worker.fetch(new Request('https://example.org/api/v1/files'), broken);
    expect(response.status).toBe(503);
  });
});

describe('the rate limit', () => {
  it('answers 429 with Retry-After when the limiter refuses', async () => {
    const limited = { ...env, RATE_LIMIT: { limit: () => Promise.resolve({ success: false }) } };
    const response = await worker.fetch(new Request('https://example.org/api/v1/files'), limited);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(((await response.json()) as { code: string }).code).toBe('rate_limited');
  });
});

describe('the pages for agents', () => {
  it('serves /auth.md as markdown and states the content signals in robots.txt', async () => {
    const auth = await get('/auth.md');
    expect(auth.headers.get('content-type')).toContain('text/markdown');
    expect(await auth.text()).toContain('needs no authentication');
    expect(await (await get('/robots.txt')).text()).toContain('Content-Signal:');
  });
});

describe('a release file larger than the host limit', () => {
  const ASSET = 'https://github.com/gabriel-neutron/GAB/releases/download/t/claims.csv';
  const redirecting = {
    ASSETS: {
      fetch: (): Promise<Response> =>
        Promise.resolve(new Response(null, { status: 302, headers: { location: ASSET } })),
    },
  };

  it('comes from the origin of the site, not as a redirect', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = ((input: URL) =>
      Promise.resolve(
        new Response(String(input) === ASSET ? 'id\n1\n' : '', { status: 200 }),
      )) as typeof fetch;
    try {
      const response = await worker.fetch(
        new Request('https://example.org/release/claims.csv'),
        redirecting,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(await response.text()).toBe('id\n1\n');
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('a redirect that is not to a GitHub release asset', () => {
  it('stays a redirect', async () => {
    const elsewhere = {
      ASSETS: {
        fetch: (): Promise<Response> =>
          Promise.resolve(
            new Response(null, { status: 302, headers: { location: 'https://example.com/x.csv' } }),
          ),
      },
    };
    const response = await worker.fetch(
      new Request('https://example.org/release/claims.csv'),
      elsewhere,
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://example.com/x.csv');
  });
});

describe('tuned', () => {
  const file = (type: string) =>
    new Response('a,b\n', { headers: { 'content-type': type, 'content-length': '4' } });
  const asking = new Request('https://example.org/', {
    headers: { 'accept-encoding': 'gzip, br' },
  });

  it('compresses a release CSV for a client that takes gzip, and the bytes decode', async () => {
    const out = tuned(asking, '/release/relations.csv', file('text/csv'));
    expect(out.headers.get('content-encoding')).toBe('gzip');
    expect(out.headers.get('content-length')).toBeNull();
    expect(out.headers.get('vary')).toContain('Accept-Encoding');
    const plain = out.body?.pipeThrough(new DecompressionStream('gzip'));
    expect(await new Response(plain).text()).toBe('a,b\n');
  });

  it('sends a HEAD answer with no encoding', () => {
    const head = new Request('https://example.org/', {
      method: 'HEAD',
      headers: { 'accept-encoding': 'gzip' },
    });
    const out = tuned(
      head,
      '/release/relations.csv',
      new Response(null, { headers: { 'content-length': '4' } }),
    );
    expect(out.headers.get('content-encoding')).toBeNull();
    expect(out.headers.get('content-length')).toBe('4');
  });

  it('keeps a hashed asset for one year and leaves it as the host sent it', () => {
    const out = tuned(asking, '/assets/graph-CWdN-9Ix.js', file('text/javascript'));
    expect(out.headers.get('cache-control')).toContain('immutable');
    expect(out.headers.get('content-encoding')).toBeNull();
  });

  it('keeps a file under /assets/ with no hash in its name for no year', () => {
    const out = tuned(asking, '/assets/logo.svg', file('image/svg+xml'));
    expect(out.headers.get('cache-control')).toBeNull();
  });

  it('sends a CSV as it is to a client that takes no gzip', () => {
    const plain = new Request('https://example.org/');
    expect(
      tuned(plain, '/release/entities.csv', file('text/csv')).headers.get('content-length'),
    ).toBe('4');
  });
});
