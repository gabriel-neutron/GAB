// WebMCP: a browser that offers in-page tools to an agent (a proposed standard) finds two read-only
// tools here. A browser without the standard ignores this file.

import { siteAddress } from './site-address';

interface ModelContext {
  registerTool(tool: {
    name: string;
    description: string;
    inputSchema: object;
    annotations?: { readOnlyHint: boolean };
    execute: (
      input: Record<string, unknown>,
    ) => Promise<{ content: { type: 'text'; text: string }[] }>;
  }): void;
}

// One slash, then letters, digits, dots, slashes and dashes: never a second slash, which would leave the site.
const PATH = /^\/(?!\/)[\w./-]*$/u;

const reply = (value: unknown): { content: { type: 'text'; text: string }[] } => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
});

/** Registers the tools when the browser has a model context. */
export const registerWebMcp = (): void => {
  // document.modelContext is the entry point now; navigator.modelContext is the old alias.
  const context =
    (document as Document & { modelContext?: ModelContext }).modelContext ??
    (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  if (context === undefined) return;
  try {
    context.registerTool({
      name: 'get_release_manifest',
      description:
        'Returns the manifest of the GAB dataset release: its version, its date and its open files with their checksums.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: async () => {
        const refused = { error: 'The manifest cannot be read.' };
        try {
          const response = await fetch(siteAddress('/release/manifest.json'));
          // A host can answer a missing file with its page, which is not JSON.
          return reply(response.ok ? await response.json() : refused);
        } catch {
          return reply(refused);
        }
      },
    });
    context.registerTool({
      name: 'open_page',
      description:
        'Opens a page of this site by its path, for example /nodes/ or /about/. The path must start with one slash.',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            pattern: PATH.source,
            description: 'The path of the page on this site, as /nodes/. It starts with one slash.',
          },
        },
        required: ['path'],
      },
      execute: (input) => {
        const path = typeof input['path'] === 'string' ? input['path'] : '';
        if (!PATH.test(path)) return Promise.resolve(reply({ error: 'Bad path.' }));
        location.assign(siteAddress(path));
        return Promise.resolve(reply({ opened: path }));
      },
    });
  } catch {
    // A browser that refuses the registration keeps the page as it is.
  }
};
