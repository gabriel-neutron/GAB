// Builds the data of the ownership map of the web report from a data release, with no database.
//
//   node tools/ownership-map.ts [release folder]   (default: the release that the site deploys)
//
// The map shows the largest network of people, companies, banks and state bodies that the links
// own, associated with, acts for, subordinate to and appoints join. It leaves out each link that
// the release marks "Proposed — not checked": the release says such a claim is not evidence. The
// script also gives each entity its place, so the page runs no layout, and its circle of closely
// linked entities.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { UndirectedGraph } from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { format, resolveConfig } from 'prettier';

import { releaseRows } from './critical-nodes-replay.ts';
import { fetchDataRelease } from './data-release.ts';

const RELEASE =
  process.argv[2] ??
  (await fetchDataRelease(resolve(fileURLToPath(new URL('..', import.meta.url)))));
const OUT = new URL('../src/features/report/data/ownership-map.json', import.meta.url);
const KINDS = new Set(['company', 'person', 'bank', 'state_body']);
const TYPES = new Set(['owns', 'associated_with', 'acts_for', 'subordinate_to', 'appoints']);
/** The entities of the first view: the most important, and each entity that links them. */
const START = 150;
/** The circles that get a colour; the others are grey. */
const COLOURED = 8;

/** The rows of a release file. */
const rows = (file: string) => releaseRows(readFileSync(join(RELEASE, file), 'utf8'));

/** How a link was checked, as a short code: the page gives the words. */
const checkOf = (label: string): string | undefined => {
  if (label.startsWith('Proposed')) return undefined;
  if (label.startsWith('Validated manually')) return 'person';
  if (label.startsWith('Accepted by rule')) return 'rule';
  if (label.startsWith('Accepted by an AI')) return 'ai';
  if (label.startsWith('Reference dataset')) return 'dataset';
  throw new Error(`Unknown origin label: ${label}`);
};

const entities = new Map(rows('entities.csv').map((row) => [row['id'] ?? '', row]));
const relations = rows('relations.csv');
const version = /version (\S+)/u.exec(readFileSync(join(RELEASE, 'entities.csv'), 'utf8'))?.[1];
const listed = new Set(
  relations.filter((row) => row['type'] === 'designated_by').map((row) => row['from_id']),
);
const kindOf = (id: string) => entities.get(id)?.['type'] ?? '';

interface Link {
  readonly from: string;
  readonly to: string;
  readonly type: string;
  readonly share: string;
  readonly check: string;
}
const links: Link[] = [];
const seenLink = new Set<string>();
for (const row of relations) {
  const from = row['from_id'] ?? '';
  const to = row['to_id'] ?? '';
  const check = checkOf(row['origin_label'] ?? '');
  const key = `${from} ${to} ${row['type'] ?? ''}`;
  if (!TYPES.has(row['type'] ?? '') || from === to || check === undefined || seenLink.has(key))
    continue;
  if (!KINDS.has(kindOf(from)) || !KINDS.has(kindOf(to))) continue;
  seenLink.add(key);
  // A share as the record gives it, with no leading word, rounded to one decimal.
  const share = (row['share'] ?? '')
    .replace(/^share\s*/iu, '')
    .replace(/\d+\.\d{2,}/u, (value) => String(Math.round(Number(value) * 10) / 10));
  links.push({ from, to, type: row['type'] ?? '', share, check });
}

const near = new Map<string, Set<string>>();
for (const link of links) {
  for (const [a, b] of [
    [link.from, link.to],
    [link.to, link.from],
  ] as const) {
    near.set(a, (near.get(a) ?? new Set()).add(b));
  }
}
const ownsOut = new Map<string, string[]>();
for (const link of links)
  if (link.type === 'owns') ownsOut.set(link.from, [...(ownsOut.get(link.from) ?? []), link.to]);
/** The number of entities that an entity holds at any depth. */
const holds = (id: string) => {
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length > 0)
    for (const next of ownsOut.get(queue.pop() ?? '') ?? [])
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
  return seen.size - 1;
};
const score = new Map(
  [...near.keys()].map((id) => [id, Math.max(near.get(id)?.size ?? 0, holds(id))]),
);
const byScore = (a: string, b: string) =>
  (score.get(b) ?? 0) - (score.get(a) ?? 0) || a.localeCompare(b);

// The network: each entity that a path joins to the entity with the highest score.
const hub = [...score.keys()].sort(byScore)[0] ?? '';
const parent = new Map<string, string | undefined>([[hub, undefined]]);
for (const queue = [hub]; queue.length > 0;) {
  const id = queue.shift() ?? '';
  for (const next of [...(near.get(id) ?? [])].sort(byScore))
    if (!parent.has(next)) {
      parent.set(next, id);
      queue.push(next);
    }
}
const network = [...parent.keys()].sort(byScore);
const index = new Map(network.map((id, at) => [id, at]));

// The circles: label propagation in a fixed order, so that a new run gives the same circles.
const circle = new Map(network.map((id) => [id, id]));
for (let round = 0; round < 15; round += 1) {
  let moved = false;
  for (const id of network) {
    const votes = new Map<string, number>();
    for (const next of near.get(id) ?? []) {
      const label = circle.get(next) ?? next;
      votes.set(label, (votes.get(label) ?? 0) + 1);
    }
    let best = circle.get(id) ?? id;
    for (const [label, count] of votes) {
      const bestCount = votes.get(best) ?? 0;
      if (count > bestCount || (count === bestCount && byScore(label, best) < 0)) best = label;
    }
    if (best !== circle.get(id)) {
      circle.set(id, best);
      moved = true;
    }
  }
  if (!moved) break;
}
const circles = Object.values(Object.groupBy(network, (id) => circle.get(id) ?? id))
  .map((members = []) => members.sort(byScore))
  .sort((a, b) => b.length - a.length || byScore(a[0] ?? '', b[0] ?? ''))
  .slice(0, COLOURED);
const colour = new Map(circles.flatMap((members, at) => members.map((id) => [id, at])));

const start = new Set<string>();
for (const id of network.slice(0, START))
  for (let at: string | undefined = id; at !== undefined && !start.has(at); at = parent.get(at))
    start.add(at);

// The places, in two steps, each from a fixed seed so that a new run gives the same map. First the
// entities of the first view, alone, so that they use the whole frame. Then all the others, with
// the first view fixed, so that each settles near the entities it links to.
const graph = new UndirectedGraph();
network.forEach((id, at) => {
  const angle = at * 2.399963;
  graph.addNode(id, { x: Math.cos(angle) * Math.sqrt(at), y: Math.sin(angle) * Math.sqrt(at) });
});
for (const link of links)
  if (index.has(link.from) && index.has(link.to) && !graph.hasEdge(link.from, link.to))
    graph.addEdge(link.from, link.to);
const first = graph.copy();
for (const id of network) if (!start.has(id)) first.dropNode(id);
forceAtlas2.assign(first, {
  iterations: 2000,
  settings: {
    ...forceAtlas2.inferSettings(first),
    scalingRatio: 20,
    gravity: 0.5,
    barnesHutOptimize: false,
  },
});
first.forEachNode((id, place) => {
  graph.mergeNodeAttributes(id, { ...place, fixed: true });
});
forceAtlas2.assign(graph, {
  iterations: 800,
  settings: {
    ...forceAtlas2.inferSettings(graph),
    scalingRatio: 20,
    gravity: 0.5,
    barnesHutOptimize: true,
  },
});

const round = (value: number) => Math.round(value * 10) / 10;
const file = {
  release: version,
  // One row per entity: label, kind, on a sanctions list (1) or not (0), x, y, circle (-1: none),
  // score, in the first view (1) or not (0). The first row is the hub.
  nodes: network.map((id) => {
    const at = graph.getNodeAttributes(id) as { x: number; y: number };
    return [
      entities.get(id)?.['label'] ?? id,
      kindOf(id),
      listed.has(id) ? 1 : 0,
      round(at.x),
      round(at.y),
      colour.get(id) ?? -1,
      score.get(id) ?? 0,
      start.has(id) ? 1 : 0,
    ];
  }),
  // One row per link: from, to (row numbers of nodes), type, share, check.
  links: links
    .filter((link) => index.has(link.from) && index.has(link.to))
    .map((link) => [index.get(link.from), index.get(link.to), link.type, link.share, link.check]),
};
// The file takes the format of the repository, so that the format check passes.
writeFileSync(
  OUT,
  await format(JSON.stringify(file), {
    ...(await resolveConfig(fileURLToPath(OUT))),
    filepath: fileURLToPath(OUT),
  }),
);
console.log(
  `${String(network.length)} entities, ${String(file.links.length)} links, ${String(start.size)} in the first view.`,
);
