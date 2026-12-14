import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import countsFile from '../../data/ownership-second-test-counts.csv?raw';
import ownersFile from '../../data/ownership-second-test-owners.csv?raw';
import companiesFile from '../../data/ownership-second-test.csv?raw';
import evidence from '../../data/ownership-evidence.json';
import { readCsv } from '../../line-panel';
import { measuresOf, pairsOf } from './regimes';

const REGIMES = ['US', 'EU', 'UK'] as const;
type Regime = (typeof REGIMES)[number];
const textOf = (slug: string): string =>
  (en.parts.find((part) => part.slug === slug)?.blocks ?? []).map((block) => block.text).join(' ');
const text = textOf('ownership');

const owners = readCsv(ownersFile);
const counts = new Map(readCsv(countsFile).map((row) => [row['regime'], row]));
const count = (regime: Regime, column: string): number => Number(counts.get(regime)?.[column]);
const companies = readCsv(companiesFile);
const names = (rows: readonly Record<string, string>[]): Set<string> =>
  new Set(rows.map((row) => row['company'] ?? ''));
const of = (regime: Regime): number =>
  names(companies.filter((row) => row['regime'] === regime)).size;
const inState = (state: string): Set<string> =>
  names(companies.filter((row) => row['state_in_2026'] === state));

describe('the second ownership test', () => {
  it('gives in the text the owners that each regime freezes', () => {
    const frozen = (regime: Regime): Set<string> =>
      new Set(
        owners
          .filter((row) => row['regime'] === regime && row['measure'] === 'asset freeze')
          .map((row) => row['owner'] ?? ''),
      );
    const all = [...frozen('US')].filter((one) => frozen('EU').has(one) && frozen('UK').has(one));
    const total = new Set(owners.map((row) => row['owner'])).size;
    expect(owners).toHaveLength(total * REGIMES.length);
    expect(text).toContain(
      `Of the ${String(total)} owners, the United States freezes the assets of ${String(frozen('US').size)}, the EU of ${String(frozen('EU').size)} and the United Kingdom of ${String(frozen('UK').size)}, and ${String(all.length)} owners have an asset freeze in the three regimes`,
    );
    for (const slug of ['summary', 'conclusion'])
      expect(textOf(slug)).toContain(
        `of ${String(total)} designated owners, ${slug === 'summary' ? '' : 'only '}${String(all.length)} have an asset freeze in the three regimes`,
      );
  });

  it('gives in the text the pairs of each class, and each pair has one class', () => {
    for (const regime of REGIMES) {
      const classes = [
        'company_listed',
        'share_meets_test',
        'share_below_test',
        'no_share_documented',
      ];
      const frozen = classes.reduce((sum, one) => sum + count(regime, one), 0);
      expect(count(regime, 'owner_frozen')).toBe(frozen);
      expect(count(regime, 'pairs')).toBe(
        count(regime, 'not_a_subsidiary') + count(regime, 'owner_not_frozen') + frozen,
      );
    }
    const say = (column: string) => REGIMES.map((regime) => String(count(regime, column)));
    const [frozenUs, frozenEu, frozenUk] = say('owner_frozen');
    const [listedUs, listedEu, listedUk] = say('company_listed');
    const [noneUs, noneEu, noneUk] = say('no_share_documented');
    expect(text).toContain(`${String(count('US', 'pairs'))} pairs, for`);
    expect(text).toContain(
      `The list names the company for ${listedUs} of the ${frozenUs} pairs with a frozen owner in the United States, for ${listedEu} of ${frozenEu} in the EU and for ${listedUk} of ${frozenUk} in the United Kingdom.`,
    );
    const open = `${noneUs} in the United States, ${noneEu} in the EU and ${noneUk} in the United Kingdom`;
    // Figure 12 shows the pairs with no share documented, and the limits give them in words.
    expect(textOf('limits')).toContain(`(${open})`);
  });

  it('draws in figure 12 the counts and the owners of the text', () => {
    for (const { regime, frozen, classes } of pairsOf) {
      expect(frozen).toBe(count(regime, 'owner_frozen'));
      expect(classes.listed).toBe(count(regime, 'company_listed'));
      expect(classes.none).toBe(count(regime, 'no_share_documented'));
      // The class of the middle is the result of the test, and the rest is the last class.
      expect(classes.meets).toBe(companies.filter((row) => row['regime'] === regime).length);
      expect(classes.listed + classes.meets + classes.other + classes.none).toBe(frozen);
    }
    const [us, eu, uk] = pairsOf.map((one) => String(one.classes.meets));
    expect(text).toContain(
      `${us ?? ''} for the United States, ${eu ?? ''} for the EU and ${uk ?? ''} for the United Kingdom`,
    );
    for (const { frozen, classes } of pairsOf)
      expect(text).toMatch(
        new RegExp(`\\b${String(classes.listed)} of (the )?${String(frozen)}\\b`),
      );
    // Each owner of the matrix has a measure of the file for each regime.
    const drawn = Object.keys(en.ownershipUi.regimes.owners);
    for (const owner of drawn) expect(Object.keys(measuresOf(owner))).toEqual([...REGIMES]);
    const total = new Set(owners.map((row) => row['owner'])).size;
    expect(text).toContain(
      `The left panel shows ${String(drawn.length)} of the ${String(total)} owners`,
    );
  });

  it('gives in the text the companies of the result, by regime and by state', () => {
    const total = names(companies).size;
    const [us, eu, uk] = REGIMES.map((regime) => String(of(regime)));
    expect(text).toContain(
      `The result is ${String(total)} companies: ${us} for the United States, ${eu} for the EU and ${uk} for the United Kingdom.`,
    );
    const elsewhere = names(companies.filter((row) => row['listed_by_other_regimes'] !== ''));
    expect(text).toContain(
      `No regime lists ${String(total - elsewhere.size)} of the ${String(total)}.`,
    );
    const [holds, changed, open] = ['holds', 'changed', 'not verified'].map(
      (one) => inState(one).size,
    );
    expect((holds ?? 0) + (changed ?? 0) + (open ?? 0)).toBe(total);
    const old = names(companies.filter((row) => /^202[0-2]/.test(row['document_date'] ?? '')));
    expect(text).toContain(
      `The share documents of ${String(old.size)} of the ${String(total)} companies have a date from 2020 to 2022; a source of 2023 or later supports the holding for ${String(holds)} companies, the state changed for ${String(changed)}, and for ${String(open)} no source proves the holding in 2026.`,
    );
    expect(textOf('summary')).toContain(
      `a date from 2020 to 2022 for ${String(old.size)} of them, ${String(total)} companies`,
    );
    // The owners of the companies of the result, with the count of each owner.
    const byOwner = new Map<string, Set<string>>();
    for (const row of companies)
      byOwner.set(
        row['owner'] ?? '',
        (byOwner.get(row['owner'] ?? '') ?? new Set()).add(row['company'] ?? ''),
      );
    const said = text.split('Their owners are ')[1]?.split(' The report data name')[0] ?? '';
    const sizes = [...byOwner.values()].map((one) => one.size).sort((a, b) => b - a);
    expect([...said.matchAll(/\((\d+)/g)].map((match) => Number(match[1]))).toEqual(sizes);
    for (const short of [
      'Sberbank',
      'VTB Bank',
      'Rosneft',
      'Sovcombank',
      'Lukoil',
      'VEB.RF',
      'Mechel',
    ]) {
      const owner = [...byOwner.keys()].find((one) =>
        one.toLowerCase().includes(short.toLowerCase()),
      );
      expect(said).toContain(`${short} (${String(byOwner.get(owner ?? '')?.size)}`);
    }
    expect(textOf('summary')).toContain(
      `${String(total)} companies meet the ownership test of a regime that freezes their owner and does not list them (United States ${us}, EU ${eu}, United Kingdom ${uk})`,
    );
    expect(textOf('conclusion')).toContain(
      `${String(total)} companies meet the ownership test of a regime that does not list them, ${eu} in the EU and ${uk} in the United Kingdom against ${us} in the United States`,
    );
    expect(textOf('limits')).toContain(`for ${String(open)} of its ${String(total)} companies`);
  });

  it('names in the body only companies of the file, with the share and the state of the file', () => {
    // The words of the source in the text, the name of the file, the share as the text gives it.
    const named = [
      ['Rosneft Singapore Pte. Ltd.', 'Rosneft Singapore Pte Limited', '100%', 'holds'],
      ['LUKOIL Securities B.V.', 'LUKOIL Securities B.V.', '100%', 'holds'],
      [
        'Sovcombank Insurance JSC',
        'Aktsionernoe Obshchestvo Sovkombank Strakhovanie',
        '99.9%',
        'holds',
      ],
      ['Rosneft Deutschland GmbH', 'Rosneft Deutschland GmbH', '100%', 'changed'],
      ['"VTB Capital", Plc', 'VTB CAPITAL PLC', '95.40%', 'changed'],
    ] as const;
    const blocks = en.parts.find((part) => part.slug === 'ownership')?.blocks ?? [];
    const block = blocks.find((one) => one.text.startsWith('Three companies show the result'));
    // The companies with a changed state come after the lead of the changed state.
    const [holds = '', changed = ''] = (block?.text ?? '').split(
      'Two companies show a changed state.',
    );
    const part = { holds, changed };
    for (const [words, name, share, state] of named) {
      const rows = companies.filter((row) => row['company'] === name);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(Number(row['share_percent'])).toBe(parseFloat(share));
        expect(row['state_in_2026']).toBe(state);
      }
      expect(part[state]).toContain(words);
      expect(part[state].slice(part[state].indexOf(words))).toContain(share);
    }
    // A changed state gets the sentence that the text gives no status of today.
    expect(changed).toContain(
      'The text does not say that one of these companies is under a regime now.',
    );
  });

  it('holds only shares that meet the test of the regime, and names each company and each owner in the table of the proofs', () => {
    for (const row of companies) {
      const share = Number(row['share_percent']);
      expect(row['regime'] === 'UK' ? share > 50 : share >= 50).toBe(true);
      expect(row['owner_entry']).not.toBe('');
      expect(row['document_url']).toMatch(/^https:\/\//u);
    }
    // The printed text names the parties through the table of the proofs: the table has one row
    // for each company of the file, with its owner and its state in 2026, and one for each owner.
    const rows = evidence.rows.filter((row) => row.group === 'Second test: 55 companies');
    expect(rows).toHaveLength(names(companies).size);
    for (const row of companies) {
      const held = rows.find((one) => one.owned.name === row['company']);
      expect(held?.owner.name).toBe(row['owner']);
      expect(held?.later_event.startsWith(row['state_in_2026'] ?? '-')).toBe(true);
    }
    const parties = evidence.rows
      .filter((row) => row.group === 'Second test: 38 owners (party rows)')
      .map((row) => row.owner.name);
    expect([...parties].sort()).toEqual(
      [...new Set(owners.map((row) => row['owner'] ?? ''))].sort(),
    );
    expect(text).toContain(
      `name the ${String(names(companies).size)} companies and the ${String(parties.length)} owners`,
    );
    // The file holds the full method that Annex A.4 gives in a short form.
    expect(evidence.method.length).toBeGreaterThan(10);
    for (const row of companies.filter((one) => one['state_in_2026'] === 'changed'))
      expect(row['state_note']).not.toBe('');
  });
});
