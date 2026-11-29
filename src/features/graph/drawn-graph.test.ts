import { MultiDirectedGraph } from 'graphology';
import { expect, test } from 'vitest';

import { drawnGraphOf } from './drawn-graph';
import type { EdgeAttrs, NodeAttrs } from './model';

const node = (label: string): NodeAttrs => ({
  x: 0,
  y: 0,
  size: 1,
  color: '#000000',
  label,
  entityType: 'company',
  type: 'company',
  candidate: false,
  degree: 1,
  isolate: false,
  unplaced: false,
});

const edge = (): EdgeAttrs => ({
  size: 1,
  color: '#000000',
  type: 'ownership',
  relationType: 'owns',
  validFrom: null,
  validTo: null,
});

const model = (): MultiDirectedGraph<NodeAttrs, EdgeAttrs> => {
  const graph = new MultiDirectedGraph<NodeAttrs, EdgeAttrs>();
  for (const id of ['a', 'b', 'c']) graph.addNode(id, node(id));
  graph.addDirectedEdgeWithKey('ab', 'a', 'b', edge());
  graph.addDirectedEdgeWithKey('bc', 'b', 'c', edge());
  return graph;
};

test('a view that keeps every node draws the model itself', () => {
  const graph = model();
  expect(drawnGraphOf(graph, null)).toBe(graph);
});

test('a view draws its nodes and only the relations between them', () => {
  const drawn = drawnGraphOf(model(), new Set(['a', 'b', 'gone']));
  expect(drawn.nodes()).toEqual(['a', 'b']);
  expect(drawn.edges()).toEqual(['ab']);
});

test('the drawn graph holds the attribute objects of the model', () => {
  const graph = model();
  const drawn = drawnGraphOf(graph, new Set(['a', 'b']));
  drawn.updateEachNodeAttributes((_node, attrs) => Object.assign(attrs, { x: 5 }));
  expect(graph.getNodeAttribute('a', 'x')).toBe(5);
  expect(graph.getNodeAttribute('c', 'x')).toBe(0);
});
