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
    for (const layer of chainEnds.layers.filter((one) => one !== 'All'))
      expect(chainEnds.of(layer).entities).toBe(criticalLayers.get(layer));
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

  it('has a caption that names the set and the day of the data file', () => {
    const caption = en.parts
      .flatMap((part) => part.blocks)
      .find((block) => block.figure?.number === 12);
    const day = new Date(`${chainEnds.day}T00:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    expect(caption?.text).toContain(chainEnds.set);
    expect(caption?.text).toContain(day);
    expect(caption?.text).toContain(`${String(chainEnds.of('All').entities)} entities`);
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
    expect(() => readChainEnds(`${file('1,,,2')}\n${row('Pay', '1,,,0')}`)).toThrow(/two times/);
    expect(() =>
      readChainEnds(
        [file('1,,,2'), row('All', '6,searched,a,1'), row('Pay', '6,searched,b,1')].join('\n'),
      ),
    ).toThrow(/class a of "All"/);
    expect(() => readChainEnds(file('1,,,2').replace('2026-12-12', '2026-12-13'))).toThrow(
      /not one day/,
    );
  });
});
