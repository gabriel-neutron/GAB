import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import evidence from '../../data/ownership-evidence.json';
import edges from '../../edges-data';

const blocks = en.parts.find((part) => part.slug === 'ownership')?.blocks ?? [];
const text = blocks.map((block) => block.text).join(' ');
const table = blocks.find((block) => block.kind === 'table')?.table;
const tableRows = (table?.groups ?? []).flatMap((group) => group.rows);
// The mark of a party that an official list names.
const LISTED = ' ●';
const bare = (cell: string | undefined) => (cell ?? '').replace(LISTED, '');
const proved = evidence.rows.filter((row) => row.verdict !== 'not proved');
const parties = proved.flatMap((row) => [row.owner, row.owned]);
// The table can give a party with no country, no second name and no words after its name.
const same = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
const shares = (cell: string | undefined) => (cell ?? '').match(/[\d.]+%/g) ?? [];
// The classes of proof of the table (a document is of a company or of a court), and the class of
// the evidence row that each one needs.
const CLASSES = [
  ['official list or act', /official list or act/],
  ['words of an act', /official list or act/],
  ['US Treasury statement', /official list or act/],
  ['stored citation', /company statement|company register/],
  ['rating-agency report', /rating report/],
  ['pleading of the company', /pleading of the company/],
  ['press', /press/],
] as const;

describe('the evidence of the named account of part 5', () => {
  it('has an evidence row with a proof for each row of table 1, and the row says no more', () => {
    expect(tableRows.length).toBeGreaterThan(0);
    for (const [who, party, relation, proof] of tableRows) {
      // The evidence rows with the same two parties. A role or a tie has no direction of
      // ownership, so its evidence row can give the parties in the other order.
      const rows = proved.filter(
        (row) =>
          (same(row.owner.name, bare(who)) && same(row.owned.name, bare(party))) ||
          (shares(relation).length === 0 &&
            same(row.owner.name, bare(party)) &&
            same(row.owned.name, bare(who))),
      );
      const [name, needs] = CLASSES.find(([one]) => proof?.startsWith(one)) ?? [];
      // One row holds the share of the table in its fact, and has the class of proof of the table.
      const row = rows.find(
        (one) =>
          shares(relation).every((share) => one.fact.includes(share)) &&
          needs?.test(one.proof_class) === true,
      );
      expect(row, `${bare(who)} / ${bare(party)}`).toBeDefined();
      expect(row?.verdict).toMatch(/^(proved|narrower wording)$/);
      // A row with the narrower wording is not a fact of a list: it is the words of an act, a
      // press report, a past holding or a holding with the year of its document.
      if (name === 'official list or act' && !proof?.includes('press'))
        expect(row?.verdict).toBe('proved');
      if (name === 'words of an act') expect(row?.verdict).toBe('narrower wording');
      if (row?.proof_class.startsWith('press')) expect(relation).toContain('press');
      // A document that the authors did not open again has these words in the cell of the proof.
      expect(proof?.includes('not opened')).toBe(
        /not opened|stored citation kept/.test(row?.opened ?? ''),
      );
    }
  });

  it('marks in table 1 each party that an official list names, and no other party', () => {
    for (const cell of tableRows.flatMap((row) => row.slice(0, 2))) {
      const named = parties.filter((one) => same(one.name, bare(cell)));
      expect(named.length > 0 ? '' : cell).toBe('');
      expect(cell.endsWith(LISTED)).toBe(named.some((one) => one.entries.length > 0));
    }
  });

  it('gives in table 1 each natural person and each holding structure of the named account', () => {
    const cells = tableRows.flatMap((row) => row.slice(0, 2)).map(bare);
    const types = /^(natural person|holding company|trust|fund)$/;
    const wanted = proved
      .filter((row) => row.in_report === 'section 5.2')
      .flatMap((row) => [row.owner, row.owned])
      .filter((party) => types.test(party.type));
    expect(
      new Set(wanted.filter((one) => one.type === 'natural person').map((one) => one.name)).size,
    ).toBe(22);
    expect(
      wanted
        .filter((party) => !cells.some((cell) => same(party.name, cell)))
        .map((one) => one.name),
    ).toEqual([]);
    // Each row of the table has a natural person or a holding structure.
    for (const row of tableRows)
      expect(
        wanted.some((party) => same(party.name, bare(row[0])) || same(party.name, bare(row[1]))),
      ).toBe(true);
  });

  it('gives in the text only shares of the state that a company document proves', () => {
    const block = blocks.find((one) =>
      one.text.startsWith('In company documents, the state holds'),
    );
    const facts = proved
      .filter(
        (row) =>
          /^(Russian Federation|JSC Rosneftegaz)/.test(row.owner.name) &&
          row.verdict === 'proved' &&
          row.proof_class.includes('company statement'),
      )
      .map((row) => row.fact);
    expect(shares(block?.text).length).toBeGreaterThan(0);
    for (const share of shares(block?.text))
      expect(facts.some((fact) => fact.includes(share))).toBe(true);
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
