import { MultiDirectedGraph } from 'graphology';

import type { EdgeAttrs, NodeAttrs } from './model';

type ModelGraph = MultiDirectedGraph<NodeAttrs, EdgeAttrs>;

/** The graph that Sigma draws: the nodes that the view keeps, and the relations between them.
 * Sigma walks each node of its graph at each refresh, a hidden node too, so a view of 78 nodes in
 * a corpus of 7000 must not give Sigma the 7000. The attribute objects are the objects of the
 * model, so a write to one graph is a write to the two. A write that Sigma must see goes through
 * this graph, because only this graph tells Sigma. `null` keeps every node: the model is drawn. */
export function drawnGraphOf(model: ModelGraph, kept: ReadonlySet<string> | null): ModelGraph {
  if (kept === null) return model;
  const drawn: ModelGraph = new MultiDirectedGraph();
  for (const node of kept) {
    if (model.hasNode(node)) drawn.addNode(node, model.getNodeAttributes(node));
  }
  model.forEachEdge((edge, attrs, source, target) => {
    if (drawn.hasNode(source) && drawn.hasNode(target)) {
      drawn.addDirectedEdgeWithKey(edge, source, target, attrs);
    }
  });
  return drawn;
}
