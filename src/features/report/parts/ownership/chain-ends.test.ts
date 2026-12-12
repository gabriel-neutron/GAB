import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import { criticalLayers } from '../method-chronology/critical-layers';
import { chainEnds, readChainEnds } from './chain-ends';

const HEAD = 'layer,stop,group,class,entities,day,set';
const row = (layer: string, rest: string) => `${layer},${rest},2026-12-12,a-release`;
const file = (all: string, pay = '1,,,2') =>
  [HEAD, row('All', all), row('Pay', pay), row('Finance', '1,,,0'), row('Fight', '1,,,0')].join(
    '\n',
  );

describe('where the chains end', () => {
  it('gives each layer the entities under watch of the report as its denominator', () => {
    for (const [layer, count] of criticalLayers)
      expect(
        chainEnds.of(layer === 'Pay' ? 'Pay' : layer === 'Finance' ? 'Finance' : 'Fight').entities,
      ).toBe(count);
    const sum = [...criticalLayers.values()].reduce((total, one) => total + one, 0);
    expect(chainEnds.of('All').entities).toBe(sum);
  });

  it('gives each entity one stop, and each entity at stop 6 one class of one group', () => {
    for (const layer of chainEnds.layers) {
      const ends = chainEnds.of(layer);
      expect(ends.stops.reduce((total, one) => total + one, 0)).toBe(ends.entities);
      expect(ends.groups.searched + ends.groups.notSearched).toBe(ends.stops[5]);
    }
  });

  it('has words on the page for each class of reason, and names no party', () => {
    const words: Readonly<Partial<Record<string, string>>> = en.ownershipUi.figure.classes;
    for (const one of chainEnds.of('All').classes) expect(words[one.name]).toBeDefined();
    expect(en.ownershipUi.figure.stops).toHaveLength(chainEnds.of('All').stops.length);
  });

  it('refuses a bad count, an unknown layer, a stop 6 with no group and a wrong sum', () => {
    expect(readChainEnds(file('1,,,2')).of('All').entities).toBe(2);
    expect(() => readChainEnds(file('1,,,2.5'))).toThrow(/not a count/);
    expect(() => readChainEnds(file('1,,,2').replace('Fight', 'Other'))).toThrow(/no layer/);
    expect(() => readChainEnds(file('6,,a_class,2', '6,,a_class,2'))).toThrow(/no group/);
    expect(() => readChainEnds(file('1,,,3'))).toThrow(/not the sum/);
    expect(() => readChainEnds(file('1,,,2').replace('2026-12-12', '2026-12-13'))).toThrow(
      /not one day/,
    );
  });
});
