import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import evidence from '../../data/ownership-evidence.json';
import edges from '../../edges-data';

const text = (en.parts.find((part) => part.slug === 'ownership')?.blocks ?? [])
  .map((block) => block.text)
  .join(' ');
const proved = evidence.rows.filter((row) => row.verdict !== 'not proved');
const parties = proved.flatMap((row) => [row.owner, row.owned]);
const STRUCTURES = new Set(['holding company', 'trust', 'fund', 'state body']);

describe('the evidence of the named account of part 5', () => {
  it('has a row with a proof for each natural person that the text names', () => {
    // A person has the name of the official list: the family name in capitals, then the entries
    // ("EU 694, OFAC 16666, UK RUS0235"). FZCO and DMCC are forms of a company.
    const named = new Set(
      [
        ...text.matchAll(
          /(?<!\w)((?:[A-Z][a-z]+ ){1,2}(?!FZCO|DMCC)[A-Z]{4,}) \((?:EU|OFAC|UK) [A-Z]*\d/g,
        ),
      ].map((match) => match[1] ?? ''),
    );
    expect(named.size).toBeGreaterThan(0);
    // Each entry that the text gives for a person is an entry of that person in the file.
    for (const [, name = '', list = ''] of text.matchAll(
      /((?:[A-Z][a-z]+ ){1,2}[A-Z]{4,}) \(((?:EU|OFAC|UK) [A-Z]*\d[^)]*)\)/g,
    )) {
      const held = parties.find((party) => party.name.startsWith(name))?.entries ?? [];
      for (const entry of list.split(', ')) {
        const [regime = '', number = ''] = entry.split(' ');
        expect(
          held.some(
            (one) => one.regime === (regime === 'OFAC' ? 'US' : regime) && one.entry === number,
          ),
        ).toBe(true);
      }
    }
    const persons = parties.filter((party) => party.type === 'natural person');
    for (const name of named)
      expect(persons.some((party) => party.name.startsWith(name))).toBe(true);
    // Each person of the file with a proof is in the text, with a list entry in force.
    // A person with no entry in the file has the name of the document, and the text holds it.
    for (const person of persons) {
      if (person.entries.length === 0) expect(text).toContain(person.name);
      else expect([...named].some((name) => person.name.startsWith(name))).toBe(true);
    }
  });

  it('has a row with a proof for each structure that the text names', () => {
    const structures = [
      'Volga Group',
      'Sequoia Treuhand Trust Reg',
      'Rosneftegaz',
      'Novoport Holding',
      'Vetus Investments',
      'Tendril Ventures PTE Limited',
      'Hara Capital S.a.r.l',
      'Mareterra Group Holding S.r.l.',
      'UCP PE Investments Limited',
      'TKH-Invest',
      'ABH Holdings S.A.',
      'QH Oil Investments LLC',
      'Gazfond',
      'VEB.RF',
      'Rostec',
      'Rosimushchestvo',
    ];
    for (const name of structures) {
      expect(text).toContain(name);
      expect(
        parties.some(
          (party) =>
            STRUCTURES.has(party.type) && party.name.toLowerCase().includes(name.toLowerCase()),
        ),
      ).toBe(true);
    }
  });

  it('states no link that has no proof', () => {
    const open = evidence.rows.filter((row) => row.verdict === 'not proved');
    expect(open.length).toBeGreaterThan(0);
    for (const row of open) {
      expect(row.in_report).toBe('not stated');
      // A company that is only in a row with no proof is not in the text, and no link of the data has such a row.
      if (row.owner.type === 'unknown' && !parties.some((party) => party.name === row.owned.name))
        expect(text).not.toContain(row.owned.name);
      expect(edges.some((edge) => edge.basis.endsWith(`, row ${String(row.row)}`))).toBe(false);
    }
  });

  it('gives each link of the ownership data a row with a proof, and no private path', () => {
    const rows = new Map(evidence.rows.map((row) => [String(row.row), row]));
    const links = edges.filter((edge) => edge.basis.startsWith('evidence table of part 5, row '));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links)
      expect(rows.get(link.basis.split('row ')[1] ?? '')?.verdict).not.toBe('not proved');
    expect(JSON.stringify(evidence)).not.toMatch(/[A-Za-z]:\\|\/home\/|\/Users\//);
  });
});
