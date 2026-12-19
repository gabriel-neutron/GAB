import { describe, expect, it } from 'vitest';
import file from '../../data/ownership-map.json';
import { MapView, modelOf } from './ownership-map-model';

const model = modelOf(file);

/** The shown entities that the shown links join to the hub. */
const reached = (view: MapView) => {
  const seen = new Set([0]);
  for (const queue = [0]; queue.length > 0; ) {
    const at = queue.pop() ?? 0;
    for (const next of view.neighbours(at))
      if (view.shown.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
  }
  return seen;
};

describe('the ownership map', () => {
  it('gives the hub the highest score and the largest mark', () => {
    const view = new MapView(model);
    const top = Math.max(...model.nodes.map((node) => node.score));
    expect(model.nodes[0]?.score).toBe(top);
    expect(model.nodes.every((_, at) => at === 0 || view.size(at) < view.size(0))).toBe(true);
  });

  it('starts with one network: each shown entity has a path of shown links to the hub', () => {
    const view = new MapView(model);
    expect(view.shown.size).toBeGreaterThan(100);
    expect(reached(view).size).toBe(view.shown.size);
  });

  it('closes the links that a click opened, and the first view comes back', () => {
    const view = new MapView(model);
    const first = [...view.shown].sort((a, b) => a - b);
    const at = first.find((one) => view.hidden(one) > 0) ?? 0;
    view.toggle(at);
    expect(view.hidden(at) === 0 || view.shown.size > first.length).toBe(true);
    expect(reached(view).size).toBe(view.shown.size);
    view.toggle(at);
    expect([...view.shown].sort((a, b) => a - b)).toEqual(first);
  });

  it('names four entities at most, or the selection and three neighbours', () => {
    const view = new MapView(model);
    expect(view.names(undefined)).toHaveLength(4);
    const names = view.names(0);
    expect(names[0]).toBe(0);
    expect(names.length).toBeLessThanOrEqual(4);
  });

  it('refuses a link to a row that does not exist', () => {
    expect(() => modelOf({ release: 'x', nodes: [], links: [[0, 1, 'owns', '', 'ai']] })).toThrow();
  });
});
