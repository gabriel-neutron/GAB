// The text that the edge worker serves for readers that are not browsers: the files for crawlers,
// the markdown twin of each page and the pages that carry the trust anchors (about, contact,
// privacy). Each function takes the address of the site, which ends with a slash, so a preview
// host and the public host both give correct addresses.

import { AI_CRAWLER_POLICY } from '@gab/release/ai-policy';
import { MAIN_PAGES } from '@gab/release/llms-txt';

export const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const REPOSITORY_URL = 'https://github.com/gabriel-neutron/GAB';

/** The data that the worker reads from the manifest of the release at the time of the request. */
export interface Release {
  readonly version: string;
  readonly date: string;
  readonly contact: string;
  readonly files: readonly string[];
}

/** The first segment of each page that the application draws. A test compares this list with the
 * files under `src/routes/`. */
export const APP_SEGMENTS: readonly string[] = [
  'about',
  'ai-use',
  'atlas',
  'bibliography',
  'claim',
  'data',
  'downloads',
  'entity',
  'exports',
  'glossary',
  'graph',
  'help',
  'map',
  'method',
  'nodes',
  'relation',
  'report-figure',
  'review',
  'search',
  'vessel',
];

const at = (site: string, folder: string): string => `${site}${folder}`;

const SUMMARY =
  'Gabriel is an open-source investigation graph in which every claim carries its source. ' +
  'The GAB dataset is the public release of that graph: entities (people, companies, vessels, ' +
  'places), the relations between them and the claims that state them, each with a label that ' +
  'tells who decided it and the documents that state it.';

// The page does not print the mail address, to limit spam.
const contactLine = (site: string): string =>
  `- Write to the maintainer. Open [${at(site, 'about')}](${at(site, 'about')}#errors) and press "Show the address", or read \`contacts.reportError\` in [the manifest](${at(site, 'release/manifest.json')}). Name the page, the figure or the claim identifier and say what is wrong.`;

const ISSUE_LINE = `- Or open an issue on [GitHub](${REPOSITORY_URL}/issues). An issue is public, so do not put private data in it.`;

/** Each version of the report: the version, the day and what changed. Add each new version at
 * the end. */
export const REPORT_VERSIONS: readonly (readonly [string, string, string])[] = [
  [
    '1.0',
    '30 November 2026',
    'the first public version, delivered to the Friedrich Naumann Foundation.',
  ],
];

/** The rights notice of the report, the dataset and the code. */
export const RIGHTS = `The text and the PDF of the report are under [CC BY 4.0](${LICENCE_URL}): you can copy, share and change them if you name the authors, link the licence and mark each change. Figure 8 is not under CC BY 4.0: it uses Global Fishing Watch data under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), so do not use it for a commercial purpose. The dataset is under CC BY 4.0, except a row whose \`licence\` column names another licence. The code is under the MIT licence.`;

/** The pages that are not in the application, with the markdown of each. */
export const STATIC_PAGES: Readonly<
  Record<
    string,
    { title: string; description: string; markdown: (site: string, r: Release) => string }
  >
> = {
  about: {
    title: 'About',
    description: 'What the GAB dataset is, who makes it and how to read a claim.',
    markdown: (site) =>
      [
        '# About the GAB dataset',
        '',
        SUMMARY,
        '',
        'The project has two layers. An AI agent reads public documents and writes only proposals. A proposal becomes evidence only when a named rule accepts it or when the analyst decides it. The label on each claim tells which of the two happened.',
        '',
        '## What the data covers',
        '',
        'The release holds sanctions, trade, shipping and ownership facts about the Russian economy and the entities that sustain it. A claim tells what its sources say. It is not proof. Keep the label of a claim when you copy it.',
        '',
        '## Where to read more',
        '',
        `- [About](${at(site, 'about/')}): the evidence standard, the labels and the limits.`,
        `- [AI use](${at(site, 'ai-use/')}): the licence and how to cite a claim.`,
        `- [Source code](${REPOSITORY_URL}): the application and the tools, under the MIT licence.`,
        `- [Contact](${at(site, 'contact')}) and [corrections](${at(site, 'corrections')}): how to report an error or to ask for a correction, and the version log of the report.`,
      ].join('\n'),
  },
  auth: {
    title: 'Authentication',
    description: 'The GAB dataset needs no sign-in: how an agent reads it and what to do on a 429.',
    markdown: (site) =>
      [
        '# Authentication for agents',
        '',
        'The GAB dataset needs no authentication. Every page, every file of the release, the MCP server and the file list are public, and no key, token or account exists. An agent does not register, claim or exchange anything.',
        '',
        '## Discover',
        '',
        `Read [llms.txt](${at(site, 'llms.txt')}) for the map of the site, ${at(site, '.well-known/ai-catalog.json')} for the catalog and ${at(site, '.well-known/mcp/server-card.json')} for the MCP server.`,
        '',
        '## Use',
        '',
        `Send a plain GET request to a file under ${at(site, 'release/')}, or a POST request with a JSON-RPC message to ${at(site, 'mcp')}. Send no Authorization header.`,
        '',
        '## Errors',
        '',
        'The interface answers 429 when one address sends many requests in a few seconds. The answer carries a Retry-After header: wait that long and send the request again. The release files are plain downloads and do not return 429.',
        '',
        '## Revocation',
        '',
        'There is no credential to revoke.',
      ].join('\n'),
  },
  contact: {
    title: 'Contact',
    description: 'How to report an error in the GAB dataset or to ask for a correction.',
    markdown: (site) =>
      [
        '# Contact',
        '',
        'Every claim in the GAB dataset can be wrong, and the project wants to know. Tell the maintainer when a claim is wrong, when a source does not say what a claim says, or when a person or a company named in the data asks for a correction.',
        '',
        '## Report an error or ask for a correction',
        '',
        contactLine(site),
        ISSUE_LINE,
        '',
        `The [corrections page](${at(site, 'corrections')}) tells what happens next and lists each version of the report.`,
      ].join('\n'),
  },
  corrections: {
    title: 'Corrections',
    description:
      'The corrections policy of the GAB report and dataset, the contact and the version log of the report.',
    markdown: (site) =>
      [
        '# Corrections',
        '',
        'The report and the dataset bring together facts from public documents. Each fact can be wrong, and the project corrects each error that it confirms. Each person or company that the report names can ask for a correction.',
        '',
        '## How to report an error',
        '',
        contactLine(site),
        ISSUE_LINE,
        '',
        '## What happens',
        '',
        '1. The maintainer reads each message and answers within one month.',
        '2. The maintainer reads the cited documents again and compares them with the claim.',
        '3. When the error is confirmed, the next release of the dataset corrects the claim, and the changelog of that release lists the change. When the text of the report is wrong, a new version of the report corrects it, and the version log below lists the change.',
        '4. When the documents support the claim, the maintainer tells you which document states it, and the claim stays.',
        '',
        '## Version log of the report',
        '',
        ...REPORT_VERSIONS.map(
          ([version, date, change]) => `- Version ${version}, ${date}: ${change}`,
        ),
        '',
        '## Rights',
        '',
        RIGHTS,
      ].join('\n'),
  },
  privacy: {
    title: 'Privacy',
    description:
      'What the GAB site stores about a reader, and which persons the data names and why.',
    markdown: (site) =>
      [
        '# Privacy',
        '',
        'The GAB site is a static site. It has no account, no form that collects data about a reader, no advertisement and no analytics script. The site sets no cookie.',
        '',
        '## What the browser stores',
        '',
        'The application keeps the theme that you choose (dark, light or system) in the local storage of your browser. That value stays on your device and the site never sends it anywhere. Delete it from the settings of your browser at any time.',
        '',
        '## What the host logs',
        '',
        'The host of the site, Cloudflare, handles each request and keeps the usual technical logs of a web server (address, time and page). The project does not read them to follow a person.',
        '',
        '## Persons named in the data',
        '',
        '- Who: the data names a natural person only when a sanctions act designates that person. Many of these persons are public officials, named for their public role. The report text also names one public figure that no sanctions act designates, Mikhail Khodorkovsky, for his public role in the history of the oil sector. These facts come from press articles and from published arbitration awards.',
        '- What: the name and the facts that a cited public document already publishes. The data holds no personal address, no telephone number and no e-mail address.',
        '- Source: official acts, public registers and other public documents. Each claim cites its documents. The project uses no leaked, hacked or stolen data.',
        '- Legal basis: the legitimate interest of the public in information on sanctions (Article 6(1)(f) of the GDPR), and the purposes of journalism and research (Article 85 and Article 89 of the GDPR).',
        `- Your rights: ask for a correction, or object to the use of your data, with the contact on the [corrections page](${at(site, 'corrections')}). The maintainer answers within one month.`,
        '- The publisher: the project publishes under a pseudonym. The pseudonym does not change your rights or the contact.',
      ].join('\n'),
  },
  docs: {
    title: 'API documentation',
    description:
      'Documentation of the open files of the GAB dataset: the files, their columns and how to read them.',
    markdown: (site, r) =>
      [
        '# GAB dataset API documentation',
        '',
        'The GAB dataset is a release: a dated folder of open files that any client reads with a plain GET request. A small read-only interface lists the files and an MCP server gives the manifest, the file addresses and a citation text. No key, no sign-in and no rate plan is needed.',
        '',
        '## Entry points',
        '',
        `- Manifest: \`GET ${at(site, 'release/manifest.json')}\` lists every file with its size and its SHA-256 checksum, the version (${r.version}) and the contacts.`,
        `- Linked data: \`GET ${at(site, 'release/dataset.jsonld')}\` is a schema.org Dataset record.`,
        `- OpenAPI description: \`GET ${at(site, 'openapi.json')}\` describes these requests for tools.`,
        `- Versioned list: \`GET ${at(site, 'api/v1/files?limit=5')}\` lists the files by page. Pass \`next\` as \`cursor\` for the next page.`,
        `- MCP server (read only, no sign-in): \`POST ${at(site, 'mcp')}\` with JSON-RPC. Its card is at \`${at(site, '.well-known/mcp/server-card.json')}\`. Tools: get_release_manifest, list_release_files, get_file_url, cite.`,
        '',
        '## Files of this release',
        '',
        ...r.files.map((file) => `- \`GET ${at(site, `release/${file}`)}\``),
        '',
        '## Errors',
        '',
        'A missing file answers with the status 404 and a JSON problem body (RFC 9457) with the members `error`, `code` and `hint`.',
        '',
        '## Source code',
        '',
        `The code of the site, the interface and the MCP server is at ${REPOSITORY_URL}, under the MIT licence.`,
        '',
        '## Licence',
        '',
        `The data is under [CC-BY 4.0](${LICENCE_URL}), except a row whose \`licence\` column names another licence. Cite the dataset and keep the label of each claim.`,
      ].join('\n'),
  },
  developers: {
    title: 'Developers',
    description: 'How to use the GAB dataset in code: no key, no sign-in, plain files.',
    markdown: (site) =>
      [
        '# Developers',
        '',
        'Use the GAB dataset like any open data set. There is nothing to register for and no key to request: every file is public and is served with a plain GET request.',
        '',
        '## Quick start',
        '',
        '1. Read the manifest to get the list of files and their checksums.',
        '2. Download the files that you need, for example the entities and the claims as CSV.',
        '3. Check the SHA-256 checksum of each file against the manifest.',
        '4. Cite the dataset and keep the label of each claim.',
        '',
        '```',
        `curl ${at(site, 'release/manifest.json')}`,
        '```',
        '',
        '## Links',
        '',
        `- [Documentation](${at(site, 'docs')}) and [OpenAPI description](${at(site, 'openapi.json')}).`,
        `- [Source code and issues](${REPOSITORY_URL}), under the MIT licence.`,
        `- [Agent skills](${at(site, '.well-known/agent-skills/index.json')}) for AI agents that use the data.`,
        '',
        '## Sandbox',
        '',
        'The public files are the same for everyone and a request cannot change them, so there is nothing to break and no separate test mode.',
      ].join('\n'),
  },
  pricing: {
    title: 'Pricing',
    description: 'The GAB dataset is free to read and to reuse under CC-BY 4.0.',
    markdown: () =>
      [
        '# Pricing',
        '',
        'The GAB dataset is free. There is no paid plan, no trial, no key and no limit set by the project.',
        '',
        '| Plan | Price | What you get |',
        '| --- | --- | --- |',
        '| Open | 0 EUR | Every page, every file of the release and the source code |',
        '',
        `The data is under [CC-BY 4.0](${LICENCE_URL}): you may copy and reuse it if you cite it. Each row shows its own licence in its \`licence\` column, and a row under CC-BY-NC 4.0 is not for a commercial use.`,
      ].join('\n'),
  },
  agents: {
    title: 'For AI agents',
    description: 'When an AI agent should use the GAB dataset, and how.',
    markdown: (site) =>
      [
        '# For AI agents',
        '',
        '## When to use this site',
        '',
        '- You need a sourced fact about sanctions, trade, shipping or ownership around the Russian economy, and you must cite the document that states it.',
        '- You need to know who decided a claim: a rule, an analyst or nobody yet.',
        '- You need a list of entities (vessels, companies, people, places) with their identifiers.',
        '',
        '## When not to use it',
        '',
        '- You need a live feed. A release is a dated snapshot.',
        '- You need proof. A claim tells what its sources say, and a claim marked as proposed was not checked.',
        '',
        '## How to call it',
        '',
        `1. Fetch [llms.txt](${at(site, 'llms.txt')}) for the map of the site.`,
        `2. Fetch [the manifest](${at(site, 'release/manifest.json')}) and then the CSV files that you need.`,
        '3. Ask for a page with `Accept: text/markdown` to get its markdown twin, or add `.md` to its address.',
        '4. Cite the claim with its permanent address and keep its label.',
        '',
        `No sign-in is needed. See [documentation](${at(site, 'docs')}).`,
      ].join('\n'),
  },
};

const pageList = (site: string): string =>
  MAIN_PAGES.map(
    ([folder, name, note]) =>
      `- [${name}](${at(site, folder === '' ? '' : `${folder}/`)}): ${note}`,
  ).join('\n');

/** The markdown of the home page. */
export const homeMarkdown = (site: string): string =>
  [
    '# GAB dataset',
    '',
    `> ${SUMMARY}`,
    '',
    'A claim tells what its sources say. It is not proof. The home page of the application is a report on the entities that sustain the war, with maps, a graph and the open files of the release.',
    '',
    '## Pages',
    '',
    pageList(site),
    '',
    '## For readers and agents',
    '',
    `- [About](${at(site, 'about')}), [Contact](${at(site, 'contact')}), [Corrections](${at(site, 'corrections')}), [Privacy](${at(site, 'privacy')}).`,
    `- [Documentation](${at(site, 'docs')}), [Developers](${at(site, 'developers')}), [For AI agents](${at(site, 'agents')}).`,
    `- [Source code](${REPOSITORY_URL}).`,
  ].join('\n');

/** The markdown of a page of the application. The pages need a script, so the twin holds the
 * purpose of the page and points to the files that hold the same facts. */
export const appMarkdown = (site: string, folder: string): string => {
  const known = MAIN_PAGES.find(([one]) => one === folder);
  const name = known?.[1] ?? folder;
  const note = known?.[2] ?? 'A page of the GAB dataset that needs a script to show its data.';
  return [
    `# ${name}`,
    '',
    note,
    '',
    `This page of the [GAB dataset](${site}) draws its data in the browser. The same facts are in the open files of the release: start with [the manifest](${at(site, 'release/manifest.json')}) or read [the documentation](${at(site, 'docs')}).`,
    '',
    SUMMARY,
    '',
    'Every claim carries a label that tells who decided it: a named rule, an analyst, or nobody yet. A claim marked as proposed was not checked and is not evidence. Keep the label when you copy a claim, and cite the documents that state it.',
    '',
    `Back to the [markdown home page](${at(site, 'index.md')}).`,
  ].join('\n');
};

/** The file `llms.txt`: a navigation index with a section for the agents and a link to each
 * section file. */
export const llmsIndex = (site: string, r: Release): string =>
  [
    '# GAB dataset',
    '',
    `> ${SUMMARY} Release ${r.version}, ${r.date}.`,
    '',
    AI_CRAWLER_POLICY === 'allow'
      ? 'Reading is allowed. Cite the claim that you use.'
      : 'The operator does not allow the known AI crawlers to read this site.',
    '',
    '## When to use this site',
    '',
    '- Use it for a sourced fact about sanctions, trade, shipping or ownership around the Russian economy. Every claim lists the documents that state it.',
    '- Use it to learn who decided a claim: a rule, an analyst or nobody yet.',
    '- Do not use it as proof or as a live feed. A release is a dated snapshot.',
    '',
    '## Pages',
    '',
    pageList(site),
    '',
    '## Sections',
    '',
    `- [Data files](${at(site, 'data/llms.txt')}): the files of the release and their checksums.`,
    `- [Report](${at(site, 'report/llms.txt')}): the report and its figures.`,
    '',
    '## Documentation',
    '',
    `- [Markdown home page](${at(site, 'index.md')})`,
    `- [For AI agents](${at(site, 'agents.md')})`,
    `- [Documentation](${at(site, 'docs.md')}) and [OpenAPI description](${at(site, 'openapi.json')})`,
    `- [Developers](${at(site, 'developers.md')}) and [pricing](${at(site, 'pricing.md')})`,
    `- [About](${at(site, 'about.md')}), [contact](${at(site, 'contact.md')}), [corrections](${at(site, 'corrections.md')}) and [privacy](${at(site, 'privacy.md')})`,
    `- [Source code](${REPOSITORY_URL})`,
    '',
    '## How to cite',
    '',
    `- The dataset: GAB dataset, release ${r.version}, ${r.date}. ${site}`,
    `- A claim: its permanent address, ${site}claim/<identifier>/, and the sources that its page lists.`,
    '',
    '## Licence',
    '',
    `- The dataset is under [CC-BY 4.0](${LICENCE_URL}). Each row shows its own licence.`,
    '',
  ].join('\n');

/** The section file of the data. */
export const dataLlms = (site: string, r: Release): string =>
  [
    '# GAB dataset: data files',
    '',
    `> The open files of release ${r.version}. Each one is a plain GET request, and the manifest lists the SHA-256 checksum of each.`,
    '',
    '## Files',
    '',
    `- [manifest.json](${at(site, 'release/manifest.json')}): the list of files, the licence and the contacts`,
    ...r.files.map((file) => `- [${file}](${at(site, `release/${file}`)})`),
    '',
  ].join('\n');

/** The section file of the report. */
export const reportLlms = (site: string): string =>
  [
    '# GAB dataset: report',
    '',
    '> The report on the entities that sustain the war, in English, with a PDF.',
    '',
    '## Pages',
    '',
    `- [Report](${at(site, '')}): the home page`,
    `- [Bibliography](${at(site, 'bibliography/')})`,
    `- [Glossary](${at(site, 'glossary/')})`,
    '',
  ].join('\n');

/** The OpenAPI description of the open files, so a tool that reads OpenAPI can call them. */
export const openApi = (site: string, r: Release): object => ({
  openapi: '3.1.0',
  info: {
    title: 'GAB dataset open files',
    version: r.version,
    description:
      'Read-only access to the open files of the GAB dataset. The files are static, so every request is a plain GET with no key and no sign-in.',
    license: { name: 'CC-BY 4.0', url: LICENCE_URL },
  },
  servers: [{ url: site.replace(/\/$/u, '') }],
  paths: {
    '/api/v1/files': {
      get: {
        operationId: 'listReleaseFiles',
        summary: 'List the files of the release, by page',
        description:
          'The files of the current release with the address of each. Read the next page with the value of `next` as `cursor`. The version of the interface is in the path.',
        parameters: [
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Files per page, from 1 to 50. The default is 5.',
            schema: { type: 'integer', minimum: 1, maximum: 50, default: 5 },
          },
          {
            name: 'cursor',
            in: 'query',
            required: false,
            description:
              'The value of `next` in the previous reply. Leave it out for the first page.',
            schema: { type: 'string', pattern: '^[0-9]+$' },
          },
        ],
        responses: {
          '200': {
            description: 'One page of files.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['data', 'total', 'next'],
                  properties: {
                    data: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['file', 'url'],
                        properties: {
                          file: { type: 'string', description: 'The name of the file.' },
                          url: { type: 'string', format: 'uri', description: 'Its address.' },
                        },
                      },
                    },
                    total: { type: 'integer', description: 'The number of files.' },
                    next: {
                      type: ['string', 'null'],
                      description: 'The cursor of the next page, or null.',
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'A parameter is not valid.',
            content: {
              'application/problem+json': { schema: { $ref: '#/components/schemas/Error' } },
            },
          },
        },
      },
    },
    '/release/manifest.json': {
      get: {
        operationId: 'getManifest',
        summary: 'Get the manifest of the release',
        description:
          'The version, the date, the contacts and the list of files with the size and the SHA-256 checksum of each.',
        responses: {
          '200': {
            description: 'The manifest.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['version', 'date', 'files'],
                  properties: {
                    version: { type: 'string' },
                    date: { type: 'string', format: 'date' },
                    files: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          path: { type: 'string' },
                          bytes: { type: 'integer' },
                          sha256: { type: 'string' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/release/{file}': {
      get: {
        operationId: 'getReleaseFile',
        summary: 'Get one file of the release',
        description: 'One file named in the manifest, as CSV, GeoJSON, JSON-LD or Markdown.',
        parameters: [
          {
            name: 'file',
            in: 'path',
            required: true,
            description: 'The name of a file in the manifest, for example entities.csv.',
            schema: { type: 'string', enum: [...r.files] },
          },
        ],
        responses: {
          '200': { description: 'The file.', content: { '*/*': { schema: { type: 'string' } } } },
          '404': {
            description: 'No such file.',
            content: {
              'application/problem+json': { schema: { $ref: '#/components/schemas/Error' } },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Error: {
        type: 'object',
        required: ['type', 'title', 'status', 'error', 'code', 'hint'],
        properties: {
          type: { type: 'string', description: 'The problem type (RFC 9457), as about:blank.' },
          title: { type: 'string', description: 'The phrase of the HTTP status.' },
          status: { type: 'integer', description: 'The HTTP status.' },
          detail: { type: 'string', description: 'The same text as error.' },
          error: { type: 'string', description: 'What went wrong.' },
          code: { type: 'string', description: 'A stable code, as not_found.' },
          hint: { type: 'string', description: 'What to do next.' },
        },
      },
    },
  },
});

/** The skills that the site lists for agents. Each one is a `SKILL.md` file. */
export const SKILLS: Readonly<
  Record<string, { description: string; body: (site: string) => string }>
> = {
  'gab-read-release': {
    description:
      'Read the open files of the GAB dataset (entities, relations, claims with sources). Use when a task needs a sourced fact about sanctions, trade, shipping or ownership around the Russian economy.',
    body: (site) =>
      [
        '# Read the GAB release',
        '',
        `1. Fetch ${at(site, 'release/manifest.json')} to get the list of files and the SHA-256 checksum of each.`,
        '2. Fetch the CSV file that you need, for example `entities.csv` or `claims.csv`.',
        '3. Check the checksum of the file against the manifest.',
        '4. Read the label of each claim before you use it. A claim marked as proposed was not checked by a rule or by a person.',
        '',
        'No key and no sign-in is needed.',
      ].join('\n'),
  },
  'gab-cite-claim': {
    description:
      'Cite a claim of the GAB dataset the right way. Use when you quote or repeat a fact that comes from this dataset.',
    body: (site) =>
      [
        '# Cite a GAB claim',
        '',
        `- Give the permanent address of the claim: ${site}claim/<identifier>/.`,
        '- Keep the label that tells who decided the claim.',
        '- Name the documents that the page of the claim lists as its sources.',
        '- Say that a claim tells what its sources say and is not proof.',
        '- Credit the dataset under CC-BY 4.0, and keep the licence of each row that you copy.',
      ].join('\n'),
  },
};
