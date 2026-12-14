import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import evidence from '../../data/ownership-evidence.json';
import network from '../../data/ownership-network.json';
import edges from '../../edges-data';

const text = (en.parts.find((part) => part.slug === 'ownership')?.blocks ?? [])
  .map((block) => block.text)
  .join(' ');
const proved = evidence.rows.filter((row) => row.verdict !== 'not proved');
const parties = proved.flatMap((row) => [row.owner, row.owned]);
const drawn = Object.values(network.parties);
// A row can give a party with the name of its country after it.
const same = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

describe('the evidence of the named account of part 5', () => {
  it('has a row with a proof for each party of figure 12, with its type and its list entries', () => {
    expect(drawn.length).toBeGreaterThan(0);
    for (const party of drawn) {
      const rows = parties.filter((one) => one.name === party.name);
      expect(rows.length).toBeGreaterThan(0);
      // The second test gives a state bank as a bank: the figure takes one type of the rows.
      expect(rows.map((row) => row.type)).toContain(party.type);
      // "OFAC" is the name of the list of the United States in the figure.
      // A row can give an entry with the name of its list before the number, or with no number.
      const entries = rows.flatMap((row) =>
        row.entries.flatMap((one) => {
          const entry = 'entry' in one ? one.entry : undefined;
          if (entry === undefined) return [];
          const number =
            /Annex I entity (\d+)/.exec(entry)?.[1] ?? entry.replace(/^(US-SDN|UK) /, '');
          return [`${one.regime === 'US' ? 'OFAC' : one.regime} ${number}`];
        }),
      );
      expect(new Set(party.entries)).toEqual(new Set(entries));
    }
    // Each natural person of the named account with a proof is in the figure.
    for (const row of proved.filter((one) => one.in_report === 'section 5.2'))
      for (const party of [row.owner, row.owned].filter((one) => one.type === 'natural person'))
        expect(drawn.some((one) => one.name === party.name)).toBe(true);
  });

  it('has a row with a proof for each link of figure 12, and draws no more than the row proves', () => {
    const rows = new Map(evidence.rows.map((row) => [row.row, row]));
    const nameOf: Readonly<Partial<Record<string, { readonly name: string }>>> = network.parties;
    for (const link of network.networks.flatMap((one) => one.links)) {
      const row = rows.get(link.row);
      const [from, to] = [nameOf[link.from]?.name ?? '', nameOf[link.to]?.name ?? ''];
      const [owner, owned] = [row?.owner.name ?? '', row?.owned.name ?? ''];
      expect(row?.verdict).toMatch(/^(proved|narrower wording)$/);
      // The two parties of the link are the two parties of its row. A role or a tie has no
      // direction of ownership, so its row can give the parties in the other order.
      expect(
        (same(owner, from) && same(owned, to)) ||
          (link.kind === 'relation' && same(owner, to) && same(owned, from)),
      ).toBe(true);
      // A share of the label is in the fact of the row.
      for (const share of link.label.match(/[\d.]+%/g) ?? []) expect(row?.fact).toContain(share);
      if (link.kind !== 'holding') continue;
      // A full line is a holding with the verdict "proved" in a document of a company or of a
      // court: the words of a list or of an act are not sufficient.
      expect(row?.verdict).toBe('proved');
      expect(row?.proof_class).toMatch(/company statement|company register|court document/);
      // Its label ends with the year of the proof: a year of the date of the row, or the year of the lists.
      const year = /\((\d{4})\)$/.exec(link.label)?.[1] ?? 'no year';
      expect(`${row?.date ?? ''} ${evidence.built}`).toContain(year);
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
