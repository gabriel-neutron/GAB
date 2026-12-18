import type { HostLease } from './host-lease.ts';
import type { ProxyLedger } from './proxy-ledger.ts';
import type { RawObject } from '@gab/store';
import { z } from 'zod';

import type { ChallengeReader } from './challenge-page.ts';
import type { Resolved } from './fetch-guard.ts';
import type { ExtraRoot } from './russian-root.ts';

/** What a tool needs from a connection. The caller opens it and decides its role. */
export interface Session {
  query(text: string, values: unknown[]): Promise<{ readonly rows: readonly unknown[] }>;
  /** Each query of this session runs on one connection. A pool session has no such promise, so a
   * setting of the connection does not reach its next query. */
  readonly pinned?: boolean;
}

/** What one web request asks of the surface: the headers, and the two caps of the answer. */
export interface WebRequest {
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  readonly maxBytes: number;
}

/** The answer of one web request. A redirect is an answer and is never followed. */
export interface WebAnswer {
  readonly status: number;
  /** The names are in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/** One POST: the headers, the body as text, and the two caps of the answer. */
export interface WebPost {
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: string;
  readonly timeoutMs: number;
  readonly maxBytes: number;
}

/** The answer of a POST, as bytes, because the answer can be an image. A redirect is an answer. */
export interface WebBytes {
  readonly status: number;
  /** The names are in lower case. */
  readonly headers: Readonly<Record<string, string>>;
  readonly bytes: Uint8Array;
}

/** The only way a web tool reaches the web. The surface builds it, so a tool holds no socket. */
export interface Web {
  get(url: string, request: WebRequest): Promise<WebAnswer>;
  /** A POST, for an API that takes its question in a body. The tool that uses it checks that the
   * surface gives it. */
  post?(url: string, request: WebPost): Promise<WebBytes>;
  /** A GET of a file, as bytes, because a text decode breaks a PDF. A redirect is an answer. */
  getBytes?(url: string, request: WebRequest): Promise<WebBytes>;
  /** The address of the local SearXNG. It is an http address on the machine itself. */
  readonly searxngUrl?: string;
  /** The key of the Brave Search API. It leaves in a header and in no address. */
  readonly braveKey?: string;
  /** The key of the Companies House API. It leaves in a header and in no address. */
  readonly companiesHouseKey?: string;
  /** The key of the OpenSanctions API. It leaves in a header and in no address. */
  readonly openSanctionsKey?: string;
  /** The token of the Global Fishing Watch API. It leaves in a header and in no address. */
  readonly gfwToken?: string;
  /** The map key of NASA FIRMS. FIRMS reads it in the address path, so the tool never stores that
   * address, never logs it and never puts it in a message. */
  readonly firmsKey?: string;
  /** The key of the UN Comtrade API. It leaves in the header Ocp-Apim-Subscription-Key and in no
   * address. */
  readonly comtradeKey?: string;
  /** The OAuth client of the Copernicus Data Space. The id and the secret leave in the body of the
   * token request and in no address. */
  readonly cdseClientId?: string;
  readonly cdseClientSecret?: string;
}

/** One passage that an item cites: the words that code found in the page, and the words around
 * them. */
export interface CheckedPassage {
  readonly document: string;
  readonly page: number;
  readonly excerpt: string;
  readonly context: string;
  /** The day when the document was published, from the caller or from its address. Null when no
   * source gives it. */
  readonly publishedOn?: string | null;
}

/** One item that the propose tool is about to write, with the passages that state it. */
export interface ItemToCheck {
  readonly ref: string;
  readonly claim: {
    readonly act: unknown;
    readonly originator: string;
    readonly modality: string;
    /** Each day of `occurred_on` that the act claims, with its weekday. */
    readonly occurredOnWeekdays?: readonly { readonly day: string; readonly weekday: string }[];
  };
  readonly passages: readonly CheckedPassage[];
}

/** The answer of the checker on one item. A verdict that is not `supported` carries the short
 * reason of the checker, which is blank when it gave none. */
export type CheckVerdict =
  | { readonly verdict: 'supported' }
  | { readonly verdict: 'not_supported' | 'unclear'; readonly reason: string };

/** What a tool needs beyond the database: the object store, the web, the clock and the resolver. */
export interface Reach {
  readonly store?: { put(object: RawObject): Promise<string> };
  /** The embedding model of search_passages. The default is the Ollama service of this PC. */
  readonly embed?: (texts: readonly string[]) => Promise<number[][]>;
  readonly web?: Web;
  readonly now: () => Date;
  /** Waits this many milliseconds. The default is a timer. A test gives a wait that ends at once. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The shared turn, pace and hold of a rate-limited host, in the state of the supervisor. A tool
   * that needs a Russian state host refuses with no value. */
  readonly hostLease?: HostLease;
  /** The ceiling of the paid proxy. With no value, no call goes to the proxy. */
  readonly proxyLedger?: ProxyLedger;
  /** The folder where a browser saves a page for the research AI to store. */
  readonly inbox?: string;
  /** Every address of a name. The default asks the resolver of the system. */
  readonly lookup?: (host: string) => Promise<readonly Resolved[]>;
  /** The range check of an address. The default refuses the machine and each private network. */
  readonly refuses?: (address: string) => boolean;
  /** The time in milliseconds that a fetch waits for a whole answer. The tool sets the default. */
  readonly fetchTimeoutMs?: number;
  /** Opens a page that a bot filter refused in a browser. With no value, the refusal stays. */
  readonly readThroughFilter?: ChallengeReader;
  /** One more root certificate and the hosts that accept it. A test gives its own; the default is
   * the Russian root and its list of hosts. */
  readonly extraRoot?: ExtraRoot;
  /** The key of the hosted proxy for Russian hosts. The default is the variable BRIGHTDATA_API_KEY. */
  readonly hostedProxyKey?: string;
  /** The address of the hosted proxy. A test gives its own; the default is the real service. */
  readonly hostedProxyEndpoint?: string;
  /** A check of each item by a model of another family, before the write. It gives the verdict
   * on each item that the checker answered. `checkMarks` says which items are written as
   * disputed. It throws a `CheckFailure` when no model could check the batch. */
  readonly check?: (items: readonly ItemToCheck[]) => Promise<ReadonlyMap<string, CheckVerdict>>;
  /** Which answer of the check disputes an item. `dispute`, the default, disputes each item with
   * no `supported` verdict, also after a `CheckFailure`. `refuted` disputes only an item that the
   * checker says its passages do not support: any other item is written with no dispute, and it
   * waits for a passed check. */
  readonly checkMarks?: 'dispute' | 'refuted';
  /** The parts of the uploads that came in more than one call, by the address of the page. Each
   * MCP session gives its own map, so the parts of two sessions do not mix. */
  readonly uploadParts?: Map<string, HeldParts>;
}

/** The parts of one upload that the server holds until its last part comes. */
export interface HeldParts {
  readonly parts: number;
  readonly type: string;
  readonly chunks: Buffer[];
  size: number;
}

/** A check that no model could run on a batch, with the one sentence that says why. */
export class CheckFailure extends Error {}

/** A request that a tool declines, with the one sentence that says why. */
export class ToolRefusal extends Error {}

export interface Tool<
  Name extends string = string,
  Input extends z.ZodType = z.ZodType,
  Output extends z.ZodType = z.ZodType,
> {
  readonly name: Name;
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  run(session: Session, input: z.output<Input>, reach?: Reach): Promise<z.input<Output>>;
}

/** Keeps the literal name and both schemas of a tool, so the catalogue can be typed by them. */
export const defineTool = <Name extends string, Input extends z.ZodType, Output extends z.ZodType>(
  tool: Tool<Name, Input, Output>,
): Tool<Name, Input, Output> => tool;

export type ToolOutcome =
  | { readonly ok: true; readonly output: unknown }
  | { readonly ok: false; readonly refusal: string };

/** The JSON Schema of the input of a tool, as a client reads it. */
export const inputSchemaOf = (tool: Tool): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(z.toJSONSchema(tool.input, { io: 'input' })).filter(
      ([key]) => key !== '$schema',
    ),
  );

type Node = Readonly<Record<string, unknown>>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const branchesOf = (node: Node): Node[] => [
  node,
  ...['anyOf', 'oneOf', 'allOf'].flatMap((key) => {
    const held = node[key];
    return Array.isArray(held) ? held.filter(isNode) : [];
  }),
];

// One step down the schema: the item of a list, the property of an object, or the value of a
// record. A union gives the first branch that holds the step.
const childOf = (node: Node, step: PropertyKey): Node | undefined => {
  for (const branch of branchesOf(node)) {
    const { items, properties, additionalProperties } = branch;
    if (typeof step === 'number' && isNode(items)) return items;
    if (typeof step !== 'string') continue;
    if (isNode(properties) && isNode(properties[step])) return properties[step];
    if (isNode(additionalProperties)) return additionalProperties;
  }
  return undefined;
};

const descriptionOf = (node: Node): string | undefined =>
  branchesOf(node)
    .map((branch) => branch['description'])
    .find((held): held is string => typeof held === 'string');

// The description nearest to the field that failed. It tells the caller how to write the value,
// so one retry is enough.
const hintAt = (schema: Node, path: readonly PropertyKey[]): string | undefined => {
  let node = schema;
  let hint: string | undefined;
  for (const step of path) {
    const next = childOf(node, step);
    if (next === undefined) break;
    node = next;
    hint = descriptionOf(node) ?? hint;
  }
  return hint;
};

const sentence = (tool: Tool, error: z.ZodError): string => {
  const schema = inputSchemaOf(tool);
  return error.issues
    .map((issue) => {
      const said =
        issue.path.length === 0 ? issue.message : `${issue.path.join('.')}: ${issue.message}`;
      const hint = hintAt(schema, issue.path);
      return hint === undefined ? said : `${said} (${hint})`;
    })
    .join('; ');
};

/** Runs a tool on a raw input. A refusal is an outcome, and a fault of the database is thrown. */
export const callTool = async (
  tool: Tool,
  session: Session,
  raw: unknown,
  reach?: Reach,
): Promise<ToolOutcome> => {
  const given = tool.input.safeParse(raw);
  if (!given.success) return { ok: false, refusal: sentence(tool, given.error) };
  try {
    return { ok: true, output: tool.output.parse(await tool.run(session, given.data, reach)) };
  } catch (cause) {
    if (cause instanceof ToolRefusal) return { ok: false, refusal: cause.message };
    throw cause;
  }
};
