import { describe, expect, it } from 'vitest';
import { en } from '../../content';
import countsFile from '../../data/ownership-second-test-counts.csv?raw';
import ownersFile from '../../data/ownership-second-test-owners.csv?raw';
import companiesFile from '../../data/ownership-second-test.csv?raw';
import { readCsv } from '../../line-panel';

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
      `Of the ${String(total)} owners, the United States freezes the assets of ${String(frozen('US').size)}, the EU of ${String(frozen('EU').size)} and the United Kingdom of ${String(frozen('UK').size)}, and ${String(all.length)} owners have an asset freeze in the three regimes.`,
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
    const [belowUs, belowEu, belowUk] = say('share_below_test');
    expect(text).toContain(`${String(count('US', 'pairs'))} pairs, for`);
    expect(text).toContain(
      `For ${String(count('US', 'not_a_subsidiary'))} pairs, a document shows that the company is not a subsidiary any more.`,
    );
    expect(text).toContain(
      `In the United States, ${frozenUs} pairs have a frozen owner, and the list names the company for ${listedUs} of them. In the EU, the list names the company for ${listedEu} of ${frozenEu} pairs. In the United Kingdom, the list names the company for ${listedUk} of ${frozenUk} pairs.`,
    );
    const open = `${noneUs} in the United States, ${noneEu} in the EU and ${noneUk} in the United Kingdom`;
    expect(text).toContain(`For ${open.replace(' in', ' pairs in')}, the regime freezes the owner`);
    expect(text).toContain(`For ${belowUs}, ${belowEu} and ${belowUk} pairs, the documented share`);
    expect(textOf('limits')).toContain(`(${open})`);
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
    expect(text).toContain(
      `supports the holding for ${String(holds)} of the ${String(total)} companies. For ${String(changed)}, the state`,
    );
    expect(text).toContain(`For ${String(open)}, no source proves the holding in 2026`);
    expect(text).toContain(
      `For ${String(open)} of the ${String(total)} companies, no source proves`,
    );
    const old = names(companies.filter((row) => /^202[0-2]/.test(row['document_date'] ?? '')));
    expect(text).toContain(
      `The share documents of ${String(old.size)} of the ${String(total)} companies have a date from 2020 to 2022.`,
    );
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
    const lead = {
      holds: 'Three companies show the result.',
      changed: 'Two companies show a changed state.',
    };
    const blocks = en.parts.find((part) => part.slug === 'ownership')?.blocks ?? [];
    for (const [words, name, share, state] of named) {
      const rows = companies.filter((row) => row['company'] === name);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(Number(row['share_percent'])).toBe(parseFloat(share));
        expect(row['state_in_2026']).toBe(state);
      }
      const block = blocks.find((one) => one.text.includes(words))?.text ?? '';
      expect(block.startsWith(lead[state])).toBe(true);
      expect(block).toContain(share);
    }
    // A changed state gets the sentence that the text gives no status of today.
    const changed = blocks.find((one) => one.text.startsWith(lead.changed))?.text ?? '';
    expect(
      changed.split('The text does not say that the company is under a regime now.'),
    ).toHaveLength(named.filter(([, , , state]) => state === 'changed').length + 1);
  });

  it('holds only shares that meet the test of the regime, and names each company in the annex with its state', () => {
    for (const row of companies) {
      const share = Number(row['share_percent']);
      expect(row['regime'] === 'UK' ? share > 50 : share >= 50).toBe(true);
      expect(row['owner_entry']).not.toBe('');
      expect(row['document_url']).toMatch(/^https:\/\//u);
    }
    // The annex names each company of the file, and says in words when no source confirms the holding.
    const items = (en.parts.find((part) => part.slug === 'annex-method')?.blocks ?? [])
      .filter((block) => block.kind === 'li')
      .map((block) => block.text);
    const open = 'State in 2026: no source confirms the holding in 2026.';
    for (const name of names(companies)) {
      const item = items.find((one) => one.startsWith(`**${name}:** Owner: `)) ?? '';
      expect(item).not.toBe('');
      expect(item.endsWith(open)).toBe(inState('not verified').has(name));
    }
    for (const owner of new Set(owners.map((row) => row['owner'] ?? '')))
      expect(items.some((one) => one.startsWith(`**${owner}:** The United States: `))).toBe(true);
    for (const row of companies.filter((one) => one['state_in_2026'] === 'changed'))
      expect(row['state_note']).not.toBe('');
  });
});
