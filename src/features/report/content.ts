import { reportTitles } from './titles';

export const report = {
  title: reportTitles.en,
  // The authors sign the report: the first screen, the end of the page and the PDF show it.
  byline: 'By Tomas Arden and Gabriel',
  subtitle: 'What keeps it running in 2026',
  summary:
    'Russia has found new buyers, new shipping arrangements and new payment channels. The report argues that this adaptation keeps trade moving, but gives its remaining partners more power over prices.',
  sea: [
    'Crude oil that does not leave Russia by pipeline passes through a small number of ports: Primorsk and Ust-Luga on the Baltic, Novorossiysk on the Black Sea, and Kozmino on the Pacific.',
    'The report links the resilience of these exports to the shadow fleet: tankers associated with countries outside the coalition and without Western insurance, as classified by the KSE Institute. In January 2026, they carried 79% of Russia’s seaborne crude exports.',
    'This does not make every shadow-fleet tanker a designated vessel. Insurance, flag and sanctions status describe different things. The report keeps these categories separate.',
  ],
  price: [
    'The Urals discount widened after the October 2025 US designations of Rosneft and Lukoil. The report considers a sanctions effect plausible, but the timing alone cannot establish causation.',
    'Buyers that stay in the market gain bargaining power. According to Kpler, refiners in India, China and Türkiye continue buying through intermediaries, while the pressure on Russian oil prices improves their margins.',
    'Urals is also the reference price used to calculate Russia’s mineral extraction tax. A deeper discount reduces what the state receives from each barrel. Continued exports and unchanged revenues are not the same thing.',
  ],
  limit:
    'The flows shown here describe loading basins only. No published source in the report links a fleet category to an individual buyer. The authors read and reviewed the whole report; the facts of the database are checked by rules and by AI agents, not one by one by a person.',
};
export const basins = [
  { name: 'Baltic', crude: 1460, products: 1551 },
  { name: 'Black Sea', crude: 391, products: 686 },
  { name: 'Pacific', crude: 1167, products: 175 },
  { name: 'Arctic', crude: 439, products: 3 },
];
export const caps = [
  {
    date: '2022-12-05',
    value: '60',
    note: 'Initial coalition price cap',
    href: 'https://eur-lex.europa.eu/eli/reg/2022/2367/oj',
  },
  {
    date: '2025-09-03',
    value: '47.6',
    note: 'Lower EU price cap',
    href: 'https://eur-lex.europa.eu/eli/reg/2025/1494/oj',
  },
  {
    date: '2026-02-01',
    value: '44.1',
    note: 'Further EU adjustment',
    href: 'https://eur-lex.europa.eu/eli/reg_impl/2026/124/oj',
  },
];
export const media = {
  src: import.meta.env.BASE_URL + 'report-media/crude-oil-tanker-in-port-arthur-texas.jpg',
  alt: 'The tanker Eagle Kinabalu passing an LNG construction site in Port Arthur, Texas.',
  caption: 'Eagle Kinabalu, Port Arthur, Texas · 2025-04-15',
  credit: 'Quintin Soloviev / Wikimedia Commons · CC0',
  href: 'https://commons.wikimedia.org/wiki/File:Crude_Oil_Tanker_in_Port_Arthur,_Texas.jpg',
};
export const secondMedia = {
  src: import.meta.env.BASE_URL + 'report-media/crude-oil-tanker-eagle-san-diego.jpg',
  alt: 'The oil tanker Eagle San Diego, viewed from the bow.',
  caption: 'Eagle San Diego · 2024-12-30',
  credit: 'Jordanroderick / Wikimedia Commons · CC0',
  href: 'https://commons.wikimedia.org/wiki/File:Crude_oil_tanker_Eagle_San_Diego.jpg',
};

// The parts of the report, in the order of the French publication (October 2026).
// Text marks: [[node_id|text]] is a reference to a node of nodes-data.ts; [^id] is a note of the part.
export interface ReportBlock {
  kind: 'p' | 'h3' | 'li' | 'figure';
  text: string;
  figure?: { number: number; title: string; unit?: string; period?: string; sources: string };
}
export interface ReportPart {
  source: string;
  slug: string;
  title: string;
  blocks: ReportBlock[];
  notes: { id: string; text: string }[];
  nodeIds: string[];
}
export const parts: ReportPart[] = [
  {
    source: 'report-en.md, Summary',
    slug: 'summary',
    title: 'Summary',
    nodeIds: ['N-P026', 'N-P030'],
    blocks: [
      {
        kind: 'p',
        text: '**The problem.** Since 2022, the European Union, the United States, the United Kingdom and their allies (the coalition) have imposed wide-ranging sanctions on Russia, from oil and gas to military technology. Yet the war goes on, and it costs more and more: at constant prices, the defence budget planned for 2025 is 2.6 times the spending of 2021. Where do the money and the technology that let Russia fight come from?',
      },
      {
        kind: 'p',
        text: '**The method.** The authors built a database of more than 7,100 entities, where every fact points to an archived document. In it, the report looks for the entities under watch: the companies, ports, ships, banks and payment channels through which the money and the goods of the war move, that the EU, OFAC or the United Kingdom has designated (put on a sanctions list), that are active in 2024-2026 and that are tied to a country that does not apply these sanctions.',
      },
      {
        kind: 'p',
        text: '**The result.** Sanctions make the war more costly for Russia, but they do not cut its money or its goods: trade moves to partners that do not apply the sanctions, and to a parallel market of tankers and payment relays.',
      },
      {
        kind: 'p',
        text: '**What the report finds.**',
      },
      {
        kind: 'li',
        text: '**Entities under watch:** The database holds 7,164 entities. 637 of them are under watch: 413 in the pay layer, 7 in the finance layer and 217 in the fight layer. The finance layer is small because the database covers banks poorly.',
      },
      {
        kind: 'li',
        text: "**Customers:** From 2021 to 2025, EU purchases from Russia fell by 84%[^1]; China became Russia's first customer, and India bought twenty times as much Russian crude by weight.",
      },
      {
        kind: 'li',
        text: '**Oil price:** From August 2023 to October 2025, Urals, the main Russian export crude, sold $10 to $16 below Brent, the North Sea reference crude, each month; since November 2025, after OFAC, the US Treasury sanctions office, designated Rosneft and Lukoil, it has sold $19 to $27 below.',
      },
      {
        kind: 'li',
        text: '**Budget:** The share of oil and gas in federal revenue falls from 51% in 2014 to 18.5% in January–September 2026, partly because that revenue is shrinking[^3].',
      },
      {
        kind: 'li',
        text: '**Currency:** The rouble was the currency of payment of 53% of Russian exports in 2025, against 14% in 2021[^4], and, according to the Russian government, the rouble and the yuan settle almost all payments with China.',
      },
      {
        kind: 'li',
        text: '**Components:** Of the priority goods for weapons that its partners declared as sold to Russia in 2025, China supplied 77% and Hong Kong 11%[^5], and parts made after the invasion turned up in Russian weapons in 2023.',
      },
      {
        kind: 'li',
        text: '**Fleet:** According to the KSE Institute of the Kyiv School of Economics, the tankers of the so-called "shadow fleet", tied to a country outside the coalition and with no Western insurance, carried 79% of the crude exported by sea in January 2026[^2]. Of 711 tankers with a dated designation, 318 called at a port at least once after it, and 22 of them called in the EU or the United Kingdom.',
      },
      {
        kind: 'li',
        text: '**Owners:** The three regimes do not freeze the same owners: of 38 designated owners, 16 have an asset freeze in the three regimes. A check of the lists alone misses companies that meet the ownership test on a documented share: 55 companies meet the ownership test of a regime that freezes their owner and does not list them (United States 13, EU 37, United Kingdom 53). The share documents have a date from 2020 to 2022, and one has a date of 2025. In a first test, documented shares reach a designated holder for 6 of 637 entities under watch.',
      },
    ],
    notes: [
      {
        id: '1',
        text: "authors' calculations based on @bruegel-tracker, fig. 2",
      },
      {
        id: '2',
        text: '@kse-rot-feb26, p. 3',
      },
      {
        id: '3',
        text: "authors' calculations based on @minfin-annual, lines 1, 1.1 and 1.2; @minfin-2026-09",
      },
      {
        id: '4',
        text: '@cbr-currency',
      },
      {
        id: '5',
        text: "authors' calculations based on @comtrade",
      },
    ],
  },
  {
    source: 'report-en.md, Introduction',
    slug: 'introduction',
    title: 'Introduction',
    nodeIds: [],
    blocks: [
      {
        kind: 'p',
        text: 'Sanctions against Russia did not begin in 2022. In 2014, after Russia annexed Crimea, the European Union froze the assets of 21 Russian and Crimean officials, barred the five largest Russian state banks from raising debt on its markets with a maturity above 90 days, and restricted sales of oil technology and of dual-use goods[^6]. In December 2016, the United States kept its sanctions in place until Russia implemented the Minsk agreements, signed in 2014 and 2015 to stop the fighting in eastern Ukraine[^7]. After the invasion of 24 February 2022, the measures changed scale: an embargo on Russian oil, a price cap on Russian oil sold elsewhere, and bans on companies (figure 1).',
      },
      {
        kind: 'p',
        text: 'Yet the war goes on in 2026, and the Russian state pays for it. At constant prices, the defence budget planned for 2025 is 2.6 times the spending of 2021[^8]. Over the same period, oil and gas revenue falls by 36%[^9].',
      },
      {
        kind: 'p',
        text: 'Which entities (companies, infrastructure, ships, banks) make it possible to finance the war? Who owns them? How do they get around the sanctions?',
      },
      {
        kind: 'p',
        text: 'The report shows which routes stay open after each measure. Open sources rarely show circumvention itself, so it gives each mechanism as a claim of its source or as a hypothesis. On ownership, it tests the ownership rules of the three regimes from open sources, and it counts the companies that meet an ownership test on a documented share and that the lists do not name (section 5).',
      },
    ],
    notes: [
      {
        id: '6',
        text: '@eu-269-2014, Annex I; @eu-833-2014, Arts. 2–5',
      },
      {
        id: '7',
        text: '@ust-jl0688',
      },
      {
        id: '8',
        text: 'authors\' calculations based on @minfin-annual, line 2.2 "Национальная оборона" [National defence], year 2021; @korsunskaya-2024; @wb-deflator',
      },
      {
        id: '9',
        text: "authors' calculations based on @minfin-annual, line 1.1; @wb-deflator",
      },
    ],
  },
  {
    source: 'report-en.md, 1 Method',
    slug: 'method-chronology',
    title: 'Method',
    nodeIds: [],
    blocks: [
      {
        kind: 'p',
        text: 'To finance a long war, Russia needs two flows: money from exports, and imported goods that it cannot produce.',
      },
      {
        kind: 'h3',
        text: 'The three layers',
      },
      {
        kind: 'p',
        text: 'The report looks at the entities that this money and these goods pass through: infrastructure, companies, ships and payment channels. Each entity has one of three functions. The report calls them layers (figure 2):',
      },
      {
        kind: 'li',
        text: '**Pay:** Earn the foreign currency that pays for the war;',
      },
      {
        kind: 'li',
        text: '**Finance:** Move that money;',
      },
      {
        kind: 'li',
        text: '**Fight:** Import the components and make the weapons.',
      },
      {
        kind: 'h3',
        text: 'Entities under watch',
      },
      {
        kind: 'p',
        text: 'An entity is under watch when it meets all three conditions below. The rule applies to each entity of the database in the same way; it selects, it does not rank:',
      },
      {
        kind: 'li',
        text: '**Exposed to sanctions:** The EU, OFAC or the United Kingdom has designated it, or a designated entity holds 50% or more of it;',
      },
      {
        kind: 'li',
        text: '**Active in 2024-2026:** A fact dated in that period;',
      },
      {
        kind: 'li',
        text: '**Tied to a third country:** Its country, or that of a direct counterparty, is outside Russia and the coalition.',
      },
      {
        kind: 'figure',
        text: 'Figure 2: The three layers of the Russian war economy and their links. Diagram by the authors.',
        figure: {
          number: 2,
          title: 'The three layers of the Russian war economy and their links',
          unit: '',
          period: '',
          sources: 'Diagram by the authors.',
        },
      },
      {
        kind: 'p',
        text: 'These are the entities where sanctions apply but activity goes on with a third country: where circumvention may be at work, and where a new measure could have an effect.',
      },
      {
        kind: 'p',
        text: 'The authors chose 2024-2026 because new sanctions[^11] closed most of the routes used in 2022-2023: the report looks at the routes that still work.',
      },
      {
        kind: 'p',
        text: 'In the database, 637 entities are under watch: 413 in the pay layer, 7 in the finance layer and 217 in the fight layer. For 572 of the 637, each condition rests on an official document.',
      },
      {
        kind: 'figure',
        text: 'Figure 1: Timeline of the main sanctions, 2014-2026. Council of the EU (2014-2026); European Commission (2022-2026); US Treasury (2023); OFAC (2025)[^10].',
        figure: {
          number: 1,
          title: 'Timeline of the main sanctions',
          unit: '',
          period: '2014-2026',
          sources:
            'Council of the EU (2014-2026); European Commission (2022-2026); US Treasury (2023); OFAC (2025)[^10].',
        },
      },
      {
        kind: 'h3',
        text: 'The data and its control',
      },
      {
        kind: 'p',
        text: 'The authors built a database of more than 7,100 entities and of the relations between them. These facts come from the official sanctions lists, company registers and published investigations. Each one points to the archived document that establishes it. The ADMIRALTY scale rates each issuer with a letter, from A (official) to F (cannot be judged; Annex A.2).',
      },
      {
        kind: 'p',
        text: 'In the data release, 12 of the 637 entities under watch no longer have an open designation. A semi-automated verification system checks the facts of the wider database: automatic rules, AI reviewers and fixed checks of each excerpt. The authors did not check each fact of the database by hand. A person checked each adverse statement about a named party in this report against its original document. Annex A describes the collection, the checks and the count.',
      },
    ],
    notes: [
      {
        id: '10',
        text: '@eu-269-2014; @eu-833-2014; @eu-2022-879; @eu-2022-2367; @eu-2022-2368; @eu-2023-250; @eu-2023-251; @eu-2025-395; @eu-2025-1494; @eu-2026-506; @eu-2026-124; @ust-jy1795; @ofac-20251022',
      },
      {
        id: '11',
        text: '@ust-jy1795',
      },
    ],
  },
  {
    source: 'report-en.md, 2 Pay, sections 2.1 to 2.3',
    slug: 'pay',
    title: 'Pay',
    nodeIds: ['N-P026', 'N-P030'],
    blocks: [
      {
        kind: 'p',
        text: 'Oil and gas carry the Russian economy. In 2021, this rent was worth 15.5% of GDP[^12]; fuels made up more than 40% of goods exports[^13], and oil and gas brought in more than a third of federal budget revenue[^14].',
      },
      {
        kind: 'h3',
        text: 'The buyers',
      },
      {
        kind: 'p',
        text: "From 2022, the EU almost closed its market to Russian oil, with an embargo on crude carried by sea, then on oil products[^15]. It also cut its purchases of Russian gas, then decided in January 2026 to stop them in stages[^16]. By contrast, Asia took over (figure 3): China became Russia's first customer, and India bought twenty times as much Russian crude by weight in 2025 as in 2021[^17]. Two reasons explain this shift[^18]:",
      },
      {
        kind: 'li',
        text: '**Price:** With fewer buyers allowed to take it, and more risk for those who do, Russian crude must be sold at a discount, so it is cheaper for the buyers that stay;',
      },
      {
        kind: 'li',
        text: '**Politics:** China and India do not apply the sanctions, and their leaders do not want to look as if they yield to the United States.',
      },
      {
        kind: 'p',
        text: 'Russian gas is also shifting to Asia. In 2025, for the first time, Gazprom sent more pipeline gas to China than to Europe[^19]. But China holds the stronger hand. It is the only possible buyer for the Yamal gas that Europe no longer takes, and it is in no rush to sign the deal for the new Power of Siberia 2 pipeline, because it does not want to rely on a single supplier.',
      },
      {
        kind: 'p',
        text: "In 2021, Gazprom sold 148.8 bcm (billion cubic metres) of pipeline gas to Europe, 26.7 bcm to Turkey and 10 bcm to China. In 2025, total Russian pipeline exports were about 115 bcm, and 38.8 bcm of that went to China. Over the same period, Russian gas production fell from 762.3 to 663 bcm. Gazprom's own output fell by 18%, from 514.8 bcm in 2021 to 420.1 bcm in 2024. In 2025, liquefied natural gas (LNG) exports also fell by 2.5%, to 31.3 million tonnes[^20].",
      },
      {
        kind: 'figure',
        text: 'Figure 3: Russian exports by buyer and crude bought from Russia, 2020-2025. Bahí Esteba et al. (2026); Eurostat (2026); UN Comtrade (2026)[^21]. Mirror data, reported by the buyer country. Coalition: EU, United States, United Kingdom, Japan, South Korea, Switzerland, Norway. Crude: EU = the 27 member states; customs data. Crude of Turkey: CREA (2026), an estimate.',
        figure: {
          number: 3,
          title: 'Russian exports by buyer and crude bought from Russia',
          unit: 'billion US dollars; million tonnes',
          period: '2020-2025',
          sources:
            'Bahí Esteba et al. (2026); Eurostat (2026); UN Comtrade (2026)[^21]. Mirror data, reported by the buyer country. Coalition: EU, United States, United Kingdom, Japan, South Korea, Switzerland, Norway. Crude: EU = the 27 member states; customs data. Crude of Turkey: CREA (2026), an estimate.',
        },
      },
      {
        kind: 'h3',
        text: 'The price and the cap',
      },
      {
        kind: 'p',
        text: 'The report compares Urals, the main Russian export crude, with Brent, the North Sea reference crude. Urals is heavier and higher in sulphur, so before the war it sold a little below Brent. In 2019, from January to early October, this gap, called the discount, averaged $0.73 a barrel for Urals loaded in the Baltic[^22]. Since December 2022, a coalition company can no longer carry, insure or finance Russian crude sold above a price cap (figure 4)[^23].',
      },
      {
        kind: 'figure',
        text: 'Figure 4: Brent, Urals and the EU price cap, 2022-2026. Federal Tax Service of Russia (2024-2026); Ministry of Finance of Russia (2023); Ministry of Economic Development of Russia (2026); World Bank (2026); EU regulations (2022-2026)[^25].',
        figure: {
          number: 4,
          title: 'Brent, Urals and the EU price cap',
          unit: 'dollars per barrel',
          period: '2022-2026',
          sources:
            'Federal Tax Service of Russia (2024-2026); Ministry of Finance of Russia (2023); Ministry of Economic Development of Russia (2026); World Bank (2026); EU regulations (2022-2026)[^25].',
        },
      },
      {
        kind: 'p',
        text: 'Above the cap, Urals travels mostly on ships and with insurers outside the coalition. The cap does not bind them (section 2.5)[^26]. Sanctions still push its price down, well beyond the quality gap[^27]. From August 2023 to October 2025, Urals was worth $10 to $16 less than Brent in each month. Since November 2025, after OFAC designated [[N-P026|Rosneft]] and [[N-P030|Lukoil]][^28] and several Indian refiners stopped buying[^29], it has been worth $19 to $27 less[^30]. The report sees a probable effect of this designation, but the series shows only a coincidence of dates.',
      },
      {
        kind: 'p',
        text: 'Refiners in India, China and Turkey keep buying through intermediaries, and the lower price improves their margins[^31]. Since 2022, China has paid less for this crude than for that of its other suppliers[^32].',
      },
      {
        kind: 'h3',
        text: 'The budget',
      },
      {
        kind: 'p',
        text: 'Russia taxes its oil on the market price of Urals at its export ports, and since 2025 no floor linked to Brent has limited that price[^33]. A bigger discount therefore cuts what the state, which pays for the war, draws from each barrel: a 10% discount on sales to China alone costs the Russian Treasury about $3 billion a year[^34].',
      },
      {
        kind: 'p',
        text: 'The share of oil and gas in federal revenue falls (figure 5) for two reasons. The first is a real decline in that revenue. In current roubles, it fell by about a quarter from 2024 to 2025, mostly because of a lower oil price, then fell again from January to September 2026[^35]. This time, according to the Ministry of Finance, the fall comes from a lower average dollar exchange rate (a strong rouble) and from a rise in the "damper", a payment from the state to oil companies that increases with world fuel prices[^36].',
      },
      {
        kind: 'figure',
        text: 'Figure 5: Oil, gas and defence in the federal budget, 2014-2026. Ministry of Finance of Russia (2026); Korsunskaya (2024); Cooper (2023; 2025); World Bank (2026)[^37]. Constant 2021 prices (GDP deflator). Hollow points: January-September (2026 provisional), estimates or planned budget.',
        figure: {
          number: 5,
          title: 'Oil, gas and defence in the federal budget',
          unit: '%; trillion 2021 roubles',
          period: '2014-2026',
          sources:
            'Ministry of Finance of Russia (2026); Korsunskaya (2024); Cooper (2023; 2025); World Bank (2026)[^37]. Constant 2021 prices (GDP deflator). Hollow points: January-September (2026 provisional), estimates or planned budget.',
        },
      },
      {
        kind: 'p',
        text: "The rest of the economy also pays more: profit tax went from 20 to 25% in 2025, and VAT from 20 to 22% in 2026[^38]. This shift is deliberate: the budget guidelines of the Ministry of Finance for 2026-2028 present the VAT rise as one way to raise non-oil-and-gas revenue to 80% of federal revenue[^39]. The report's hypothesis is that an ever more expensive defence rests more and more on other taxes and on the deficit.",
      },
    ],
    notes: [
      {
        id: '12',
        text: "authors' calculations based on @wb-oil-rents; @wb-gas-rents | Oil rents (9.67%) plus natural gas rents (5.86%) in 2021.",
      },
      {
        id: '13',
        text: '@wb-fuel-exports',
      },
      {
        id: '14',
        text: "authors' calculations based on @minfin-annual, lines 1 and 1.1, year 2021",
      },
      {
        id: '15',
        text: '@eu-2022-879, Art. 3m',
      },
      {
        id: '16',
        text: '@eu-2026-261, recitals 1 and 10',
      },
      {
        id: '17',
        text: "@bruegel-tracker, fig. 2; authors' calculations based on @comtrade | Crude oil (HS 2709) imported from Russia, as India reports it: 88.7 Mt in 2025 against 4.5 Mt in 2021, that is 19.5 times by weight and 19.6 times by CIF value.",
      },
      {
        id: '18',
        text: '@kpler-rosneft',
      },
      {
        id: '19',
        text: '@interfax-gazprom-china',
      },
      {
        id: '20',
        text: '@carnegie-pos2; @osw-gas-2021; @interfax-gas-forecast; @reuters-lng; @nv-gazprom-2025',
      },
      {
        id: '21',
        text: '@bruegel-tracker, fig. 2; @eurostat-comext; @comtrade; @crea-tracker',
      },
      {
        id: '22',
        text: '@reuters-urals-2019',
      },
      {
        id: '23',
        text: '@eu-2022-2367, Art. 3n',
      },
      {
        id: '25',
        text: '@fts-mineral-tax; @minfin-urals; @mined-urals; @wb-pink-sheet; @eu-2022-2367; @eu-2022-2368; @eu-2025-1494; @eu-2026-124',
      },
      {
        id: '26',
        text: '@kse-rot-feb26, p. 3',
      },
      {
        id: '27',
        text: '@kpler-rosneft',
      },
      {
        id: '28',
        text: '@ofac-20251022',
      },
      {
        id: '29',
        text: '@kse-rot-feb26, p. 2',
      },
      {
        id: '30',
        text: "authors' calculations based on @wb-pink-sheet; @fts-mineral-tax; @mined-urals | Urals: monthly average price published by the Ministry of Economic Development; Brent: World Bank monthly average. The series has no Urals value for September to November 2023.",
      },
      {
        id: '31',
        text: '@kpler-rosneft',
      },
      {
        id: '32',
        text: '@econ4ua-china, p. 4',
      },
      {
        id: '33',
        text: '@fts-mineral-tax; @mined-urals; @ru-tax-code, Art. 342(3)',
      },
      {
        id: '34',
        text: '@econ4ua-china, pp. 4–5',
      },
      {
        id: '35',
        text: '@minfin-annual, line 1.1 "Нефтегазовые доходы" [Oil and gas revenue]; @minfin-2025-09, p. 1',
      },
      {
        id: '36',
        text: '@minfin-2026-09, p. 1 and table; @ng-damper',
      },
      {
        id: '37',
        text: "authors' calculations based on @minfin-annual, lines 1, 1.1 and 2.2; @minfin-2026-09; @korsunskaya-2024; @sipri-2023, p. 17; @sipri-2025, p. 9, Table 6; @wb-deflator",
      },
      {
        id: '38',
        text: '@fts-profit-tax; @fts-vat',
      },
      {
        id: '39',
        text: '@minfin-guidelines, pp. 21, 30',
      },
    ],
  },
  {
    source: 'report-en.md, 2 Pay, sections 2.4 to 2.6',
    slug: 'ports-fleet',
    title: 'Ports and fleet',
    nodeIds: ['N-P001', 'N-P002', 'N-P005', 'N-P011', 'N-P007', 'N-P025'],
    blocks: [
      {
        kind: 'h3',
        text: 'The ports',
      },
      {
        kind: 'p',
        text: 'Russian crude that does not leave by pipeline leaves Russia through a few ports, mainly [[N-P001|Primorsk]] and [[N-P002|Ust-Luga]] on the Baltic, [[N-P005|Novorossiysk]] on the Black Sea and [[N-P007|Kozmino]] on the Pacific[^40]. Traffic at the first three, all goods included, held up despite the embargo. In 2025, it exceeded its 2021 level (figure 6)[^41].',
      },
      {
        kind: 'p',
        text: 'Sanctions ended up targeting these ports themselves. Since February 2025, an EU company can no longer deal, save for listed exceptions, with these three ports, since April 2026 with [[N-P011|Tuapse]] and Murmansk, and since July 2026 with Vysotsk[^42]. Like the price cap, these measures bind only EU companies.',
      },
      {
        kind: 'h3',
        text: 'The fleet',
      },
      {
        kind: 'p',
        text: 'To leave ports closed to companies of the coalition, the crude needs ships that do not depend on them. These are mostly the tankers of the so-called "shadow fleet", tied to a country outside the coalition and with no Western insurance[^43]. Neither the cap nor the port ban touches them. The report\'s hypothesis is that their growth since the embargo helps explain why port traffic, all goods included, held up until 2025.',
      },
      {
        kind: 'figure',
        text: 'Figure 6: Traffic at Russian oil ports, 2014-2025 and January-April 2026. ASOP (2022-2026); PortNews (2018; 2019; 2021); NMTP (2017; 2020)[^44]. Novorossiysk includes the CPC terminal.',
        figure: {
          number: 6,
          title: 'Traffic at Russian oil ports',
          period: '2014-2025 and January-April 2026',
          sources:
            'ASOP (2022-2026); PortNews (2018; 2019; 2021); NMTP (2017; 2020)[^44]. Novorossiysk includes the CPC terminal.',
        },
      },
      {
        kind: 'p',
        text: 'Most Russian crude exported by sea travels on these ships (figure 7). Among the designated tankers, the most common flags are those of Panama, Russia, Barbados and Gabon (figure 9). Apart from Russia, these are flags of convenience (of states that register foreign-owned ships with few checks); they also serve ordinary trade, so a flag alone does not signal circumvention. According to the US Treasury, [[N-P025|Sovcomflot]], the Russian state shipowner, sought to circumvent sanctions by transferring the management of tankers to Stream Ship Management, based in the United Arab Emirates. In January 2025, the United States designated that company for its activity in the Russian energy sector[^45].',
      },
      {
        kind: 'h3',
        text: 'Vessel sanctions',
      },
      {
        kind: 'p',
        text: "Sanctions also target the ships themselves, by their International Maritime Organization (IMO) number, which never changes, while their name, flag, owner and AIS (the radio signal that gives a ship's name and position) identity can change. However, designation does not stop port calls (figure 8)[^46]. Of 711 tankers with a dated designation, 318 called at a port at least once after it, and 22 of them called in the EU or the United Kingdom. In December 2025, more than one designated tanker in five still loads Russian oil[^47].",
      },
      {
        kind: 'figure',
        text: 'Figure 7: Russian oil exported by sea, January 2026. Dodonov et al. (2026). “Other countries” is a balance calculated by the authors. Shares: Raghunandan et al. (2026), based on Kpler[^48].',
        figure: {
          number: 7,
          title: 'Russian oil exported by sea',
          period: 'January 2026',
          sources:
            'Dodonov et al. (2026). “Other countries” is a balance calculated by the authors. Shares: Raghunandan et al. (2026), based on Kpler[^48].',
        },
      },
      {
        kind: 'p',
        text: 'The three sanctions regimes do not move at the same pace. When the EU and the United States designate the same ship, the United States does so first for 168 of the 198 tankers that both designate, more than eight cases out of ten (figure 9)[^49]. For tankers on two or more of the three lists, the median gap from the first designation to the second is 87 days[^130].',
      },
      {
        kind: 'figure',
        text: 'Figure 8: Port calls of designated tankers after their designation. Global Fishing Watch (2026); Office of Foreign Assets Control (2026); FCDO (2026); Council Regulation (EU) No 833/2014, Annex XLII (2026). Data from a record scan of 30 October 2026, LNG tankers included, and AIS port calls to 26 October 2026. Powered by Global Fishing Watch[^50].',
        figure: {
          number: 8,
          title: 'Port calls of designated tankers after their designation',
          unit: 'ships',
          sources:
            'Global Fishing Watch (2026); Office of Foreign Assets Control (2026); FCDO (2026); Council Regulation (EU) No 833/2014, Annex XLII (2026). Data from a record scan of 30 October 2026, LNG tankers included, and AIS port calls to 26 October 2026. Powered by Global Fishing Watch[^50].',
        },
      },
      {
        kind: 'p',
        text: "A designated ship also often changes hands. On the archived pages of Ukrainian military intelligence (GUR), a party to the conflict, 427 of 757 ships that give both a designation date and an owner or manager date show an owner or manager that started after the designation[^51]. The report's hypothesis is that targeting the company that manages the tankers, and the country where it is based, would reach the fleet more surely than targeting each ship.",
      },
      {
        kind: 'figure',
        text: 'Figure 9: Tankers designated by the EU, the United Kingdom and OFAC. Office of Foreign Assets Control (2026); FCDO (2026); Council Regulation (EU) No 833/2014, Annex XLII (2026)[^52].',
        figure: {
          number: 9,
          title: 'Tankers designated by the EU, the United Kingdom and OFAC',
          sources:
            'Office of Foreign Assets Control (2026); FCDO (2026); Council Regulation (EU) No 833/2014, Annex XLII (2026)[^52].',
        },
      },
    ],
    notes: [
      {
        id: '40',
        text: '@ust-jy1795; @sp-kozmino',
      },
      {
        id: '41',
        text: '@asop, p. 1; @portnews; @nmtp-2017, pp. 7–8; @nmtp-2020, p. 1; @kse-rot-feb26, p. 3',
      },
      {
        id: '42',
        text: '@eu-2025-395, Annex XIV; @eu-2026-506, Annex XVI; @eu-2026-1848, Annex IX',
      },
      {
        id: '43',
        text: '@kse-rot-feb26, p. 3',
      },
      {
        id: '44',
        text: '@asop, p. 1; @portnews; @nmtp-2017, pp. 7–8; @nmtp-2020, p. 1',
      },
      {
        id: '45',
        text: '@ust-jy2777, Annex 2',
      },
      {
        id: '46',
        text: "authors' calculations based on @gfw-port-visits; @ofac-sdn; @uk-list; @eu-833-2014 | Rule: the tankers with a dated designation in the stored lists, and their AIS port calls in the Global Fishing Watch data after the first dated designation.",
      },
      {
        id: '47',
        text: '@kse-rot-feb26, p. 2',
      },
      {
        id: '48',
        text: '@kse-rot-feb26, pp. 2–8; @crea-jan26',
      },
      {
        id: '49',
        text: "authors' calculations based on @ofac-sdn; @eu-833-2014 | Rule: the first dated designation of each regime for each tanker of the fleet data. Of the 198 tankers that both the EU and OFAC designate, OFAC is first for 168 (84.8%) and the EU for 30, with no designation on the same day. For 394 of these 396 first designations, one stored act, notice or press release that the fleet data cite gives both the IMO number and the date. For the other 2, the press release gives the date and the vessel name, and the stored OFAC list gives the IMO number for that name (53 documents). Data: a record scan of 30 October 2026, LNG tankers included.",
      },
      {
        id: '130',
        text: "authors' calculations based on @ofac-sdn; @uk-list; @eu-833-2014-cons-2026 | Rule: for each tanker that at least two of the three regimes designate, the days from the first dated designation by one regime to the first dated designation by a second regime. Data: a record scan of 30 October 2026, LNG tankers included.",
      },
      {
        id: '50',
        text: "authors' calculations based on @gfw-port-visits; @ofac-sdn; @uk-list; @eu-833-2014",
      },
      {
        id: '51',
        text: "authors' calculations based on @gur-fleet | Rule: the count takes the stored ship pages that give both a designation date and the start date of the current owner or manager. A change counts when the start date is after the earliest designation date; the same day or the same month does not count.",
      },
      {
        id: '52',
        text: "authors' calculations based on @ofac-sdn; @uk-list; @eu-833-2014-cons-2026 | Data: a record scan of 30 October 2026, LNG tankers included.",
      },
    ],
  },
  {
    source: 'report-en.md, 3 Finance',
    slug: 'finance',
    title: 'Finance',
    nodeIds: ['N-M002', 'N-M008', 'N-M003', 'N-M004', 'N-M009', 'N-M007', 'N-M037', 'N-M040'],
    blocks: [
      {
        kind: 'p',
        text: 'Selling oil is not enough: Russia must also be paid, and pay its foreign suppliers. Before the war, most of these payments went through the dollar and the euro, and so through banks that the coalition controls.',
      },
      {
        kind: 'h3',
        text: 'The rouble and the yuan',
      },
      {
        kind: 'p',
        text: 'From 2022, the United States[^53] and the United Kingdom[^54] froze the assets of the large Russian banks, including [[N-M002|VTB]] and [[N-M008|Sberbank]]. The EU removed several of them, VTB and Sberbank among them, from SWIFT, the network that banks use to send payment orders[^55]. Russian firms then moved from the currencies of "unfriendly" countries (as Moscow calls the countries that apply sanctions), such as the dollar and the euro, to the rouble and to other currencies, such as the yuan (figure 10)[^56].',
      },
      {
        kind: 'figure',
        text: 'Figure 10: Settlement currency of Russian exports and imports, 2019-2025. Central Bank of Russia (2026)[^57]. Currencies of “unfriendly” countries: “unfriendly countries” is the term of the Russian government (list 430-r); the series adds up the currencies of these countries. Shares of all settlements, in %.',
        figure: {
          number: 10,
          title: 'Settlement currency of Russian exports and imports',
          unit: 'percentage of total',
          period: '2019-2025',
          sources:
            'Central Bank of Russia (2026)[^57]. Currencies of “unfriendly” countries: “unfriendly countries” is the term of the Russian government (list 430-r); the series adds up the currencies of these countries. Shares of all settlements, in %.',
        },
      },
      {
        kind: 'p',
        text: "With China, the shift goes further. At the end of 2023, the yuan settled as large a share of all Russian export revenue as the rouble (35.8% and 35.7% in December)[^58], and, according to the Russian government, the rouble and the yuan settle almost all payments between the two countries[^59]. This choice protects the trade from sanctions, but it ties Russia to a partner that accounts for about 40% of its trade, while Russia accounts for only a few per cent of Chinese trade[^60]. On the report's hypothesis, China can therefore set its terms.",
      },
      {
        kind: 'h3',
        text: 'Payment relays',
      },
      {
        kind: 'p',
        text: 'A payment in yuan is still exposed to US sanctions, because the bank that settles it still needs the dollar for the rest of its business. US Executive Order 14114 of December 2023 exposes to sanctions any foreign bank that helps the Russian military-industrial base, and from June 2024 any significant transaction with [[N-M002|VTB]] or [[N-M008|Sberbank]][^61]. Banks in third countries therefore withdrew. According to the Russian business newspaper Vedomosti, the Chinese bank that served as the main channel for Russian importers cut its ties with them in February 2024[^62], Turkish and Emirati banks returned transfers or closed accounts[^63], and in August 2024, according to a US congressional commission and to a source close to the Russian government quoted by Reuters, Chinese banks cancelled or paused Russian payments en masse[^64]. Payments moved to other relays, and the sanctions followed:',
      },
      {
        kind: 'li',
        text: '**Subsidiaries of Russian banks (China, India, [[N-M004|Kazakhstan]], Belarus):** The [[N-M002|VTB]] branch in Shanghai became the main route for payments to China[^65]. From June 2024, the US Treasury included the VTB and [[N-M008|Sberbank]] offices in China and India in their designations[^66]; the EU then banned transactions with [[N-M003|VTB Shanghai]] and with the VTB subsidiaries in Kazakhstan and Belarus[^67], and then, in 2026, with [[N-M009|Sberbank India]] and [[N-M007|India VTB]][^68].',
      },
      {
        kind: 'li',
        text: '**Small Chinese border banks (Heihe, Suifenhe):** According to Reuters, a handful of small banks near the border, which it does not name, took over from the large banks. Separately, the EU listed Heihe Rural Commercial Bank and Suifenhe Rural Commercial Bank in 2025 and removed them in 2026[^69].',
      },
      {
        kind: 'li',
        text: '**Banks in Central Asia and Armenia (Kyrgyzstan, [[N-M004|Kazakhstan]], Armenia):** In 2024, Armenian and Kazakh banks stopped accepting the Russian Mir card, because of the risk of secondary sanctions (US sanctions on a foreign firm that deals with a designated party)[^70]. Kyrgyzstan then concentrated rouble payments in two banks in which the state holds a stake, [[N-M026|Capital Bank]] and [[N-M025|Keremet Bank]][^71]. The EU targeted both banks in 2026, after two other Kyrgyz banks[^72].',
      },
      {
        kind: 'li',
        text: "**Payment agents (Russia, China, Hong Kong, [[N-M004|Kazakhstan]]):** They receive the importer's roubles and pay in its place; in 2024, their share of cross-border payments rose from under 20% to up to 80%, according to Vedomosti, quoted by The Bell[^73].",
      },
      {
        kind: 'li',
        text: '**SPFS:** The Russian equivalent of SWIFT is open to foreign banks, which OFAC threatens to designate if they join it[^74].',
      },
      {
        kind: 'p',
        text: 'According to FinCEN, the US Treasury office against financial crime, [[N-M037|A7]], the best-known payment agent, pays the foreign counterparty through a sub-agent in a third country, such as Hong Kong or Kyrgyzstan, from a bank account outside Russia. Where bank channels are restricted, A7 can also move value in [[N-M040|A7A5]], a digital token advertised as backed by rouble deposits at [[N-M013|Promsvyazbank]][^75]. After the US, UK and EU designations in the second half of 2025, then new Russian rules on crypto-assets and the loss of its points of access, the daily volume of this token fell by 96% between July 2025 and June 2026[^76].',
      },
      {
        kind: 'p',
        text: 'According to the European Council on Foreign Relations, the United Arab Emirates welcomes Russian capital and companies without applying Western sanctions. Their banks limit some payments with Russia for fear of US sanctions, but no measure by the Emirati state against Russia is known[^77].',
      },
      {
        kind: 'p',
        text: 'The report therefore hypothesises that each wave of designations does not close a channel, but pushes payments towards a smaller relay, further from the dollar. The dollar does not disappear, because the sub-agents of [[N-M037|A7]] still pay in dollars, yuan, dirhams and euros[^78]. The lever therefore remains the bank that keeps this access, and that bank can leave the channel: in 2026, the EU removed three Tajik banks from its list, because they took measures[^79].',
      },
    ],
    notes: [
      {
        id: '53',
        text: '@ust-jy0608, p. 1; @ust-jy0705, p. 1',
      },
      {
        id: '54',
        text: '@uk-list',
      },
      {
        id: '55',
        text: '@eu-2022-345, Art. 5h; @eu-833-2014-cons-2026, Annex XIV',
      },
      {
        id: '56',
        text: '@bell-middlemen',
      },
      {
        id: '57',
        text: '@cbr-currency',
      },
      {
        id: '58',
        text: '@cbr-risks-2024, p. 6',
      },
      {
        id: '59',
        text: '@tass-yuan',
      },
      {
        id: '60',
        text: '@econ4ua-china, p. 4',
      },
      {
        id: '61',
        text: '@ust-jy2011; @ust-jy2404',
      },
      {
        id: '62',
        text: '@mt-chinese-bank; @bell-china',
      },
      {
        id: '63',
        text: '@bloomberg-turkish-banks; @mt-uae-banks',
      },
      {
        id: '64',
        text: '@uscc-2025; @reuters-payment-hurdles',
      },
      {
        id: '65',
        text: '@bell-middlemen',
      },
      {
        id: '66',
        text: '@ust-jy2404',
      },
      {
        id: '67',
        text: '@eu-2025-395, Annex XI, p. 383; @eu-2025-2033, p. 115',
      },
      {
        id: '68',
        text: '@eu-2026-1848, Annex VIII',
      },
      {
        id: '69',
        text: '@reuters-workaround; @eu-833-2014-cons-2025, Annex XLV, Part A; @eu-2026-506, Annex XV; @scmp-banks | Reuters does not name the banks; the names come from the EU list.',
      },
      {
        id: '70',
        text: '@rferl-armenia; @interfax-mir-kz',
      },
      {
        id: '71',
        text: '@24kg-ruble; @timesca-president; @akchabar-keremet; @24kg-capital',
      },
      {
        id: '72',
        text: '@eu-2025-2033, Annex XIV, p. 116; @eu-2026-506, Annex XV, Part B, p. 70; @timesca-eu',
      },
      {
        id: '73',
        text: '@bell-middlemen',
      },
      {
        id: '74',
        text: '@cbr-annual-2025, p. 187; @ofac-spfs',
      },
      {
        id: '75',
        text: '@fincen-a7, pp. 2–5',
      },
      {
        id: '76',
        text: '@ust-sb0225, p. 1; @elliptic-a7a5',
      },
      {
        id: '77',
        text: '@ecfr-uae; @ifi-aug-2026; @mt-uae-banks | The Moscow Times supports only the last sentence of the paragraph, on the limits on payments by Emirati banks.',
      },
      {
        id: '78',
        text: '@fincen-a7, p. 5',
      },
      {
        id: '79',
        text: '@eu-2026-506, recital 14, p. 2, and Annex XV, p. 70',
      },
    ],
  },
  {
    source: 'report-en.md, 4 Fight',
    slug: 'fight',
    title: 'Fight',
    nodeIds: ['N-F097'],
    blocks: [
      {
        kind: 'p',
        text: 'A Russian cruise missile or attack drone contains chips, sensors and engines that Russia does not make, or not in sufficient numbers. Oil money must buy these parts abroad, although the coalition has closed its own markets.',
      },
      {
        kind: 'h3',
        text: 'The suppliers',
      },
      {
        kind: 'p',
        text: 'Since 2022, the coalition no longer sells to Russia either its military technologies or its dual-use technologies[^80]. Those most useful to its weapons are gathered in a shared list called CHP (Common High Priority), such as integrated circuits or computer numerical control machine tools[^81].',
      },
      {
        kind: 'p',
        text: 'China and Hong Kong take the place of the coalition (figure 11), but in two different roles. China is above all a producer: for most of the dual-use technologies it sells to Russia, its exports rise without its imports rising, and re-export affects only a dozen high-technology products[^82]. Measures against China therefore affect production.',
      },
      {
        kind: 'p',
        text: 'Hong Kong is a platform. It takes a rising share of Russian imports of processors and integrated circuits, in place of the coalition, which may signal re-exported Western chips[^83]. Hong Kong applies only the sanctions decided by the UN Security Council, which do not target Russia: EU and US sanctions are not part of its law, although US export controls still follow goods of US origin. A company there can hide its owner and be created or dissolved quickly, so Hong Kong suits shell companies, which have no real activity of their own[^84]. Sanctions on intermediaries in Hong Kong can therefore affect the transit and the payment.',
      },
      {
        kind: 'figure',
        text: 'Figure 11: Exports of CHP goods to Russia, 2021-2025. UN Comtrade (2026); Risinger et al. (2026)[^85].',
        figure: {
          number: 11,
          title: 'Exports of CHP goods to Russia',
          unit: 'million USD',
          period: '2021-2025',
          sources: 'UN Comtrade (2026); Risinger et al. (2026)[^85].',
        },
      },
      {
        kind: 'h3',
        text: 'The price of the goods',
      },
      {
        kind: 'p',
        text: 'This change of suppliers has a price: from the spring of 2022, Russian imports became more expensive, and the main cause is neither transport nor the detour through neighbouring countries. According to the CEPII, a French research centre, the cause is probably the margins of the suppliers that stayed on the market. The departure of Western competitors lets them raise these margins, in particular for strategic goods[^86]. Dependence on China sharpens this effect: the premium that Russia pays China for priority goods rises with the Chinese share of its purchases, and for computer numerical control machine tools, with no other seller, Russia must accept the Chinese price[^87]. Sanctions therefore do not cut off access to these goods, but they make them more costly, most of all for goods bought from China.',
      },
      {
        kind: 'h3',
        text: 'The routes of the components',
      },
      {
        kind: 'p',
        text: "Russia's neighbours can also serve as a route. Armenia, Kazakhstan and Kyrgyzstan form a customs union with it[^88]. Kazakhstan and Kyrgyzstan have sold it far more CHP goods since 2021; Armenia's sales peaked in 2022 and fell below their 2021 level in 2025[^89]. To learn which goods end up in weapons, investigators take apart Russian weapons that have fallen in Ukraine and record the brand and date of each component[^90]. Most parts with a date of manufacture were made between 2014 and 2021, but investigators also find parts made after the invasion, such as twelve components of two Geran-2 attack drones, reported in 2023: purchases continue despite the controls[^91]. These purchases go through intermediaries. One on the sanctions lists is [[N-F097|Pixel Devices]] in Hong Kong: according to OFAC, it shipped at least $210 million of electronics to Russia from April 2022, and the EU lists it among the entities that support Russia's defence and security sector[^92]. These sources do not link it to the drone components above. Sanctions lists name many intermediaries and few makers of the parts[^93].",
      },
      {
        kind: 'p',
        text: 'Yet weapon debris gives a biased picture of where the parts come from. The public catalogue of the GUR, a party to the conflict, attributes a US-headquartered brand to two thirds of its components. Above all, the brand does not say where the part is made. From January to October 2023, by value, 61% of Russian imports of critical components of the brands found in weapons came from companies headquartered in the United States. Only 8% were produced there, against 35% in China[^94]. Tracing a part back along its chain, from factory to weapon, therefore takes shipment-level data, which this report does not have.',
      },
    ],
    notes: [
      {
        id: '80',
        text: '@eu-833-2014, Arts. 2 and 4; @ec-chp-list',
      },
      {
        id: '81',
        text: '@kse-chp-q1, pp. 1, 9',
      },
      {
        id: '82',
        text: '@econ4ua-china, p. 9',
      },
      {
        id: '83',
        text: '@kse-chp-q2, p. 3; @carnegie-hk',
      },
      {
        id: '84',
        text: '@hk-lcq2-2019; @uscc-2025',
      },
      {
        id: '85',
        text: "authors' calculations based on @comtrade; @kse-chp-q1, p. 3",
      },
      {
        id: '86',
        text: '@cepii-2025, pp. 1, 6, 8',
      },
      {
        id: '87',
        text: '@kse-chp-q2, pp. 5–6',
      },
      {
        id: '88',
        text: '@kse-chp-q1, p. 7',
      },
      {
        id: '89',
        text: "authors' calculations based on @comtrade | CHP goods exported to Russia, as each country reports them (figure 11, million USD), from 2021 to 2025: Kazakhstan 62.5 to 186.8, Kyrgyzstan 1.8 to 15.8, Armenia 5.3 to 3.3, with a peak of 94.6 in 2022.",
      },
      {
        id: '90',
        text: '@rusi-silicon, p. 24',
      },
      {
        id: '91',
        text: '@car-components; @car-shahed',
      },
      {
        id: '92',
        text: '@ust-jy2318, Annex 1; @eu-833-2014-cons-2026, Annex IV, entry 925 "Pixel Devices Limited"',
      },
      {
        id: '93',
        text: '@ust-jy2651; @state-2025-01-15',
      },
      {
        id: '94',
        text: "authors' calculations based on @gur-components; @kse-export-controls, p. 16 | In the GUR catalogue, 4,206 of 6,252 components (67.3%) carry the brand of a maker headquartered in the United States.",
      },
    ],
  },
  {
    source: 'report-en.md, 5 Who owns what',
    slug: 'ownership',
    title: 'Who owns what',
    nodeIds: ['N-P026', 'N-O004'],
    blocks: [
      {
        kind: 'p',
        text: 'An ownership rule can also apply a sanction to a company that a designated party owns. This part tests the ownership rules of the United States, the EU and the United Kingdom two times. The first test climbs from the 637 entities under watch to their owners. The second test goes down from the designated owners to the companies that they hold. The authors fixed the method of each test before its collection, except the check against later events (Annex A.4).',
      },
      {
        kind: 'p',
        text: 'In the United States, an entity that blocked persons own 50% or more, directly or indirectly and in aggregate, is itself blocked; the rule counts ownership, and for control by other means OFAC only advises caution[^95]. The EU guidance sets the same threshold, adds up the holdings of the listed persons, and counts control as well[^96]. The United Kingdom asks for more than 50% of the shares or of the voting rights, or for control; its sanctions office says that it would not simply add up the holdings of several designated persons[^97]. In 2023, two English judgments read control in two ways: the Court of Appeal said, in a passage that its decision did not need, that control through a political office can count; the High Court then asked for an influence that exists[^98]. The two tests of this part use shares only.',
      },
      {
        kind: 'p',
        text: 'Only the authority of a regime or a court decides the legal status of a company. An ownership rule applies to a company that no list names, so a check of the lists alone does not show such a company. This part gives the result of a test of a rule: it does not give the legal status of a company.',
      },
      {
        kind: 'h3',
        text: 'The companies that meet the ownership test and that the lists do not name',
      },
      {
        kind: 'p',
        text: 'The second test takes each pair of a designated owner and a company or bank that this owner holds in the record: 253 pairs, for 38 owners that are legal persons. For 2 pairs, a document shows that the company is not a subsidiary any more. The lists were read on 14 December 2026[^100].',
      },
      {
        kind: 'p',
        text: 'The three regimes do not freeze the same owners. An ownership rule applies only where the owner has an asset freeze: a sector measure, such as a limit on financing, does not count. Of the 38 owners, the United States freezes the assets of 31, the EU of 24 and the United Kingdom of 30, and 16 owners have an asset freeze in the three regimes. The EU has only a sector measure for Rosneft, Gazprom Neft, Gazprombank and Transneft[^103], and it has no measure for Lukoil, Severstal, MMK and SUEK, which the United States and the United Kingdom freeze.',
      },
      {
        kind: 'p',
        text: 'The regimes also do not list the same companies. In the United States, 225 pairs have a frozen owner, and the list names the company for 156 of them. In the EU, the list names the company for 16 of 132 pairs. In the United Kingdom, the list names the company for 17 of 235 pairs. So the United States names most subsidiaries one by one, and the EU and the United Kingdom leave them to the ownership rule.',
      },
      {
        kind: 'p',
        text: 'The result is the count of the companies that a regime does not list, whose owner that regime freezes, and whose documented share meets the ownership test of that regime: 50% or more for the United States and the EU, more than 50% for the United Kingdom. The first count gave 72 companies, above the minimum of 20 that the method fixed (Annex A.4). The authors then checked each company against later events. The check removed 17 companies: for 15, the holding ended (a merger, a liquidation, a sale or a share that fell below the test); for 1, the sources do not show if the company still exists; 1 was in the record under two names. The check also removed one row of the United States, because OFAC deleted the entry of the company on 2 April 2024. The result is 55 companies: 13 for the United States, 37 for the EU and 53 for the United Kingdom. No regime lists 12 of the 55.',
      },
      {
        kind: 'p',
        text: 'A source of 2023 or later supports the holding for 32 of the 55 companies. For 8, the state of the company changed: the company is in administration, in trusteeship or in liquidation, or it has a new name. For 15, no source proves the holding in 2026, because the Russian company register withholds the data of some companies (Annex A.4). The text names none of these 15.',
      },
      {
        kind: 'p',
        text: 'Three companies show the result. On the share of 100% that the consolidated financial statements of Rosneft for 2020 state (12 February 2021), and on the listing of Rosneft (OFAC SDN list, entry 17022; UK Sanctions List, entry RUS3064), Rosneft Singapore Pte. Ltd. meets the ownership test of the United States and of the United Kingdom. The United States and the United Kingdom do not list it[^106]. On the share of 100% that the consolidated financial statements of Lukoil for 2021 state (2 March 2022), and on the listing of Lukoil (OFAC SDN list, entry 17248; UK Sanctions List, entry RUS3094), LUKOIL Securities B.V. meets the ownership test of the United States and of the United Kingdom. The United States and the United Kingdom do not list it[^107]. On the share of 99.9% that the interim financial statements of Sovcombank state (29 November 2021), and on the listing of Sovcombank (Regulation (EU) No 269/2014, Annex I, entity 81; UK Sanctions List, entry RUS0255), Sovcombank Insurance JSC meets the ownership test of the EU and of the United Kingdom. The EU and the United Kingdom do not list it; the United States lists it[^108].',
      },
      {
        kind: 'p',
        text: 'Two companies show a changed state. On the share of 2020 that the same statements of Rosneft state (100%), Rosneft Deutschland GmbH meets the ownership test of the United States and of the United Kingdom, and these two regimes do not list it. According to the Centre for Eastern Studies (OSW), the German state put the assets of Rosneft in Germany in trusteeship in 2022, and a decision of 27 February 2026 set a new trusteeship with no end date; an OFAC general licence of 5 March 2026 names the company[^109]. The text does not say that the company is under a regime now. On the share of 2019 that the consolidated financial statements of VTB Bank state (95.40%), and on the listing of VTB Bank by the three regimes, "VTB Capital", Plc meets the three ownership tests, and no regime lists it. The company went into administration on 6 December 2022[^110]. The text does not say that the company is under a regime now.',
      },
      {
        kind: 'p',
        text: 'A larger class stays open. For 50 pairs in the United States, 63 in the EU and 143 in the United Kingdom, the regime freezes the owner and does not list the company, and the sources that we read document no share. For 4, 1 and 6 pairs, the documented share is below the test.',
      },
      {
        kind: 'h3',
        text: 'The first test: the entities under watch',
      },
      {
        kind: 'p',
        text: 'The first test climbs from each entity under watch to its owners and ends at one of six stops (figure 12); an entity with several owners takes the stop of highest priority (Annex A.4). For 77 of the 637 entities, the sources that we searched document an owner: 7 entities end at the state (stop 1), 63 at a designated party (stop 2) and 7 at a party that is not designated (stop 3). For 29 entities, a register was searched and it does not publish the owner (stop 4). All 29 are in the corporate register of the Marshall Islands, so this stop measures what one register publishes.',
      },
      {
        kind: 'figure',
        text: "Figure 12: Where the ownership chains of the entities under watch end. Authors' calculations based on OFAC (2026); FCDO (2026); Regulation (EU) No 269/2014 (2026)[^101]. The data release data-2026-11-30.1 gives the 637 entities under watch. The chains were read in the database on 12 December 2026: they are not in that release (Annex A.4). At stops 4, 5 and 6, the sources that we searched document no owner at the end of the chain. Stop 6 measures the search, not the entity.",
        figure: {
          number: 12,
          title: 'Where the ownership chains of the entities under watch end',
          sources:
            "Authors' calculations based on OFAC (2026); FCDO (2026); Regulation (EU) No 269/2014 (2026)[^101]. The data release data-2026-11-30.1 gives the 637 entities under watch. The chains were read in the database on 12 December 2026: they are not in that release (Annex A.4). At stops 4, 5 and 6, the sources that we searched document no owner at the end of the chain. Stop 6 measures the search, not the entity.",
        },
      },
      {
        kind: 'p',
        text: 'For the 531 other entities, no search ended the chain (stop 6)[^102]. For 64 of them, a register was searched and the chain stays open: for 63, the register gives the shareholders only for a fee or after a sign-in. For the 467 others, no search was made, and Annex A.4 gives the reasons.',
      },
      {
        kind: 'p',
        text: 'A share rule needs a documented share at each step up to a designated holder, and a designation text can state that a party is "owned or controlled by" a second party with no share. So 63 entities end at a designated party, but documented shares reach a designated holder for 6 of the 637. The method set a minimum of 30 (Annex A.4), so the first test does not compare the three regimes. This limit is the reason for the second test.',
      },
      {
        kind: 'h3',
        text: 'The holdings of the state and the changes of owner',
      },
      {
        kind: 'p',
        text: 'The ownership chains of the 637 entities hold 10 holdings of a state body. Four have a documented share, and one of the four shares comes from a company disclosure: according to the shareholder page of [[N-P026|Rosneft]], a Russian state company, the state held 100% of [[N-O004|Rosneftegaz]] on 1 July 2021[^99].',
      },
      {
        kind: 'p',
        text: 'The EU guidance reads a transfer of shares close to a designation as a possible sign of retained control[^104]. The count therefore looks for a change of owner or of manager within 365 days before or after the first designation, for each entity under watch and each vessel of one[^105]. Of the 837 with a dated designation, 548 have an owner or a manager in the record, and 27 have one with a date. The count finds no change, and 27 cases are too few to show a change or to exclude one. Of 1,015 relations of owner or manager, 29 have a date, and 23 of these dates come only from Ukrainian military intelligence (GUR), a party to the conflict. These are counts, with no cause.',
      },
      {
        kind: 'h3',
        text: 'The limits',
      },
      {
        kind: 'p',
        text: 'The two tests have these limits:',
      },
      {
        kind: 'li',
        text: '**The age of the documents:** The share documents of 54 of the 55 companies have a date from 2020 to 2022. The statements of Sberbank, VTB Bank and Sovcombank that we read for the later years hold no table of shares.',
      },
      {
        kind: 'li',
        text: '**The state in 2026:** For 15 of the 55 companies, no source proves the holding in 2026.',
      },
      {
        kind: 'li',
        text: '**The sources:** Sites of Russian issuers and the Russian company register did not answer from the network of the collection. So the class with no share documented is large, and it measures the search, not the companies.',
      },
      {
        kind: 'li',
        text: '**The lists:** For the United Kingdom, only the UK Sanctions List was read. An act that is later than the list files is not in the count.',
      },
      {
        kind: 'li',
        text: '**The rule:** The second test counts ownership only, and it does not add the shares of two owners. The EU and the United Kingdom also count control, so more companies can meet the test of a regime than the count shows.',
      },
      {
        kind: 'li',
        text: '**The registers of the first test:** One register does not publish the owner (29 entities); others give the shareholders only for a fee or after a sign-in (63).',
      },
      {
        kind: 'li',
        text: '**The collection of the first test:** For 467 entities, no search was made. The result describes this collection, not all that open sources hold: a new search can move an entity out of stop 6.',
      },
      {
        kind: 'p',
        text: 'The report also cannot test whether the regimes designate less often an entity with no owner documented: that group has 29 entities, below the minimum of 30 set before the count.',
      },
    ],
    notes: [
      {
        id: '95',
        text: '@ofac-guidance-2014; @ofac-faq-401',
      },
      {
        id: '96',
        text: '@eu-council-best-practices, points 63–65 | The EU Best Practices are guidance of the Council, in the version of 3 July 2024: they are not a legal act.',
      },
      {
        id: '97',
        text: '@uk-si-2019-855, regulation 7; @hmt-ofsi-guidance, section 4 | The guidance adds the holdings when a joint arrangement links the designated persons or when one controls the rights of the other.',
      },
      {
        id: '98',
        text: '@ewca-civ-2023-1132, paras 225–233; @ewhc-2023-2866, paras 70–71',
      },
      {
        id: '100',
        text: "authors' calculations based on @ofac-sdn-xml; @uk-list-xml; @eu-269-2014-cons-nov | The OFAC file has the date of 10 December 2026, the UK file the date of 14 December 2026 and the consolidated text of the EU act the date of 16 November 2026. Three tables of the report data give the proof of the counts. The first table gives the measure of each regime for each owner, with the list entry. The second table gives the pairs of each class. The third table gives the 55 companies, each with the share, the document, its date and the state in 2026.",
      },
      {
        id: '103',
        text: '@eu-833-2014-cons-nov | The act names Rosneft, Gazprom Neft and Transneft in Annexes VI and XIX, and Gazprombank in Annex III. The United States also has only a sector measure for Transneft.',
      },
      {
        id: '106',
        text: '@rosneft-fs-2020; @acra-entities | Note 39 of the statements gives "Rosneft Singapore Pte. Ltd." at 100.00%. The register data of Singapore, updated on 16 November 2026, give a live company and no shareholder. The lists name the owner "OPEN JOINT-STOCK COMPANY ROSNEFT OIL COMPANY" (OFAC) and "PJSC Rosneft Oil Company" (United Kingdom, listed on 15 October 2025).',
      },
      {
        id: '107',
        text: '@lukoil-ifrs-2021; @gleif-lukoil-securities | Note 33 of the statements (p. 42) gives "LUKOIL Securities B.V." at 100.00%. The record of the legal entity identifier, read on 14 December 2026, gives an active company and PJSC LUKOIL as its accounting parent. The lists name the owner "LUKOIL OAO" (OFAC) and "PJSC Oil Company LUKOIL" (United Kingdom, listed on 15 October 2025).',
      },
      {
        id: '108',
        text: '@sovcombank-ifrs-9m-2021; @cbr-sovcombank-insurance | Note 36 of the statements (p. 65) gives "Sovcombank Insurance JSC" at 99.9% of the voting rights on 30 September 2021. The register of the Bank of Russia gives an active insurer and no shareholder. The lists name the owner "Sovcombank" (EU, listed on 8 April 2022) and "PJSC SOVCOMBANK" (United Kingdom, listed on 28 February 2022).',
      },
      {
        id: '109',
        text: '@rosneft-fs-2020; @osw-rosneft-2026; @ofac-gl-129a | Note 39 of the statements gives "Rosneft Deutschland GmbH" at 100.00%.',
      },
      {
        id: '110',
        text: '@vtb-ifrs-2019; @ch-vtb-capital | Note 46 of the statements (p. 109) gives "VTB Capital", Plc at 95.40% on 31 December 2019. The lists name the owner "VTB BANK PUBLIC JOINT STOCK COMPANY" (OFAC SDN list, entry 17013), "VTB Bank" (Regulation (EU) No 269/2014, Annex I, entity 82) and "VTB Bank (Public Joint-Stock Company)" (UK Sanctions List, entry RUS0250). The UK company register gave the status "In Administration" on 14 December 2026.',
      },
      {
        id: '101',
        text: "authors' calculations based on @ofac-sdn; @uk-list; @eu-269-2014-cons",
      },
      {
        id: '102',
        text: "authors' calculations based on @ofac-sdn; @uk-list; @eu-269-2014-cons | One fixed calculation counts the branches of the chains read on 12 December 2026, by stop. The chains have 662 branches: 12 at stop 1, 67 at stop 2, 8 at stop 3, 29 at stop 4, 0 at stop 5 and 546 at stop 6. Entities at stop 6 by country of the record: Hong Kong 90; no country in the record 70; Seychelles 65; United Arab Emirates 50; China 46; Russia 39; India 36; vessels with no country 32 (4 other vessels at stop 6 are in other lines of this list); Turkey 23; Liberia 14; Mauritius 9; Vietnam 7; Antigua and Barbuda 6; Thailand 6; no row in the file of reasons 5; Singapore 4; Azerbaijan, Panama, Samoa and Serbia 3 each; British Virgin Islands, Kyrgyzstan, Marshall Islands and Moldova 2 each; 8 other countries 1 each; 1 entity with two countries.",
      },
      {
        id: '99',
        text: '@rosneft-shareholders, p. 1 | Count on the chains read on 12 December 2026. The record states no country for a state body: the authors read the 10 holdings, and 9 are holdings of a Russian state body.',
      },
      {
        id: '104',
        text: '@eu-council-best-practices, point 67(c)',
      },
      {
        id: '105',
        text: "authors' calculations based on @ofac-sdn; @uk-list; @eu-269-2014-cons; @gur-fleet | The count takes 1,128 entities under watch and vessels that are members of one; 837 have a dated designation. The designation day is the earliest start day of the designations of the entity or of the vessel, each regime and each status. A start day with no earlier owner or manager is a first dated holder and no change: 20 of the 837 have one within 365 days. A second window of 180 days and a baseline of the 730 days before the main window also show no change. The day of a relation can be the day of a document and not the day of a transfer.",
      },
    ],
  },
  {
    source: 'report-en.md, 6 Limitations',
    slug: 'limits',
    title: 'Limitations',
    nodeIds: ['N-M037'],
    blocks: [
      {
        kind: 'h3',
        text: 'Limits of the evidence',
      },
      {
        kind: 'p',
        text: 'The report does not measure the effect of sanctions: where no source establishes a causal link, that link remains a hypothesis. Five more limits apply:',
      },
      {
        kind: 'li',
        text: '**Coverage of the database:** It covers maritime transport well, but banks and armaments poorly. It links few companies to a payment or a component, and it gives an amount for almost none.',
      },
      {
        kind: 'li',
        text: '**Reliability of sources:** The letter rates the issuer, not the truth of each claim. The report shows it only for official issuers. It omits the letters of the press and of think tanks, so the reader cannot weigh their facts.',
      },
      {
        kind: 'li',
        text: '**Mirror data:** Because Russia no longer publishes its trade by product, the report reads the declarations of its partners, which therefore cover only part of the trade. The United Arab Emirates reports no product-level data to UN Comtrade, the UN trade database; the last monthly data date from December 2023 for Vietnam, February 2024 for Kazakhstan and February 2025 for Thailand[^127].',
      },
      {
        kind: 'li',
        text: '**Ownership:** The second ownership test uses share documents of 2020 to 2022 and counts ownership only, and no source proves the holding in 2026 for 15 of its 55 companies. The first test is not complete: no search was made for 467 of the 637 entities under watch, and the chains were read in the database on 12 December 2026, after the data release that the report names (section 5).',
      },
      {
        kind: 'li',
        text: "**The fleet:** Changes of owner and manager come from the GUR, a party to the conflict. It gives the vessel's current owner or manager and the date it took up the role, but rarely the first change after designation[^128]. The Global Fishing Watch registry shows the loss of the AIS identity tied to the IMO number. This remains a lead: the report does not measure it, and the database has archived that registry only since 28 October 2026.",
      },
      {
        kind: 'p',
        text: 'Rules and AI agents check each fact of the wider database (Annex A). The authors did not check each fact of the database by hand. So each fact of the database must be checked at its source before anyone uses it for a designation. A person checked each adverse statement about a named party in this report against its original document.',
      },
      {
        kind: 'h3',
        text: 'Research leads',
      },
      {
        kind: 'p',
        text: 'These limits point to directions for research:',
      },
      {
        kind: 'li',
        text: '**Measure the effect of sanctions:** Compare monthly series of prices and export volumes with the dates of designation, to test whether a designation really widens the discount on Russian crude.',
      },
      {
        kind: 'li',
        text: "**Document payments and components:** Link the relevant companies to payments and components, with amounts, to learn what volume passes through Kyrgyz banks and [[N-M037|A7]]'s sub-agents.",
      },
      {
        kind: 'li',
        text: '**Complete the ownership tests:** Read the sources that did not answer, to class the pairs with no share documented (50 in the United States, 63 in the EU and 143 in the United Kingdom). Search the registers that the collection did not reach, and read the registered owner of each vessel, to apply the ownership rules to more than 6 entities under watch.',
      },
    ],
    notes: [
      {
        id: '127',
        text: '@comtrade; @kse-chp-q1, p. 3',
      },
      {
        id: '128',
        text: '@gur-fleet; @gfw-port-visits',
      },
    ],
  },
  {
    source: 'report-en.md, Conclusion',
    slug: 'conclusion',
    title: 'Conclusion',
    nodeIds: ['N-P026', 'N-P030', 'N-M037', 'N-F097'],
    blocks: [
      {
        kind: 'p',
        text: 'Sanctions weigh on the Russian economy, but they do not stop it: oil and gas revenue falls while other taxes rise to pay for an ever costlier defence, the discount on Russian crude has widened, and imported goods cost more. The war costs more to wage, but it can still be financed.',
      },
      {
        kind: 'p',
        text: "Russia adapts in two ways. It relies on a parallel market on the margins of Western sanctions: tankers outside the coalition, managers based in third countries and payment agents. And, legally, it turns to partners that do not apply the sanctions: China and India buy its oil, and China sells it most of the priority goods for weapons. These partners pay less for its oil and charge more for their goods, because Russia has few other choices. According to the report's hypothesis, part of the cost of sanctions for Russia thus becomes a gain for its new partners.",
      },
      {
        kind: 'p',
        text: "Sanctions therefore work only in part, for three reasons. First, only the coalition applies them: Russia's main partners do not, and the UN Security Council has decided no sanctions against Russia (section 4.1), which holds a veto there. Second, the coalition does not act as one: for tankers on two or more of the three lists, the median gap from the first designation to the second is 87 days (section 2.6), and of 38 designated owners, only 16 have an asset freeze in the three regimes (section 5.1). Third, on the report's hypothesis, new measures are slower than the channels that they target. The ownership rules extend a designation to the companies of a designated owner, but a check of the lists alone misses companies that meet the ownership test on a documented share: 55 companies meet the ownership test of a regime that does not list them, 37 in the EU and 53 in the United Kingdom against 13 in the United States (section 5.1). Only the authority of a regime or a court decides the legal status of a company. A general recommendation follows: publish the companies that meet an ownership test on a documented share, as the list of the United States already names most of them.",
      },
      {
        kind: 'p',
        text: 'EU sanctions follow these channels step by step. They go up the chain: the product, then the means, then the source. The EU first targeted oil, through the embargo and the price cap, then the vessels that carry it, then the ports it leaves from. Each step answers the circumvention of the one before and arrives late; the report assumes that the parallel market re-forms faster than the lists grow.',
      },
    ],
    notes: [],
  },
  {
    source: 'report-en.md, Annex A Research method',
    slug: 'annex-method',
    title: 'Index',
    nodeIds: [],
    blocks: [
      {
        kind: 'h3',
        text: 'The database',
      },
      {
        kind: 'p',
        text: 'The report rests on a database of entities (such as companies, vessels, sites, ports, banks, persons, legal acts) and of the relations between them. Each fact in the database points to an archived document, with the page and the excerpt that establish it. On 30 November 2026, the date of the snapshot, the database holds 7,164 entities in its public data release (data-2026-11-30.1). The count of entities under watch runs on this release. The database and its website are an independent project of the authors: they are not part of this publication, and the funder of the report did not review them. A legal act or an event cannot be under watch, so the count tests 6,662 entities.',
      },
      {
        kind: 'p',
        text: 'These documents come from the official sanctions lists (OFAC, United Kingdom, EU acts), from company registers, from public statistics, from research institutes and from investigative press. A search result was never cited. The documents of the data release were retrieved between 7 October and 27 November 2026; the last corrections of the database date from 28 November 2026.',
      },
      {
        kind: 'p',
        text: 'The store keeps each document as received, under its SHA-256 hash, which is also its document id. The database records the address and the date of retrieval, with no time of day. The raw files are in a private store. The accounts of the application can add a file there but cannot delete it. The store keeps no older version of a file. They are not published, and no web archive copy is recorded.',
      },
      {
        kind: 'h3',
        text: 'Source rules',
      },
      {
        kind: 'li',
        text: 'A designation is cited from the official line of the OFAC list, of the UK list or of the EU act.',
      },
      {
        kind: 'li',
        text: 'The portal of Ukrainian military intelligence (GUR) is cited sheet by sheet, and its claims remain attributed to the GUR, a party to the conflict.',
      },
      {
        kind: 'li',
        text: 'No data that comes from a leak is cited, but a press article about a leak may be.',
      },
      {
        kind: 'li',
        text: 'A source that is known but not archived remains a lead and does not count as a fact.',
      },
      {
        kind: 'li',
        text: 'The reliability of the issuer of each source follows a scale adapted from the NATO grading system, also called the ADMIRALTY scale, from A (an official issuer on its own record) to F (cannot be judged)[^129]; a party to the conflict is rated C at most. A separate digit from 1 to 6 rates each fact by the number of independent issuers that give it. The report shows the letter of official issuers only.',
      },
      {
        kind: 'li',
        text: 'Each source has a level set from its terms of use, which were read. A source whose terms forbid reuse stays internal: a fact can cite it, but its data are not republished.',
      },
      {
        kind: 'h3',
        text: 'Selecting the entities under watch',
      },
      {
        kind: 'p',
        text: 'The three conditions of the Method section apply in the same way to all entities in the database:',
      },
      {
        kind: 'li',
        text: '**Exposed to sanctions:** A designation relation to an EU, OFAC or UK list, or a holding of 50% or more by a designated entity;',
      },
      {
        kind: 'li',
        text: '**Active in 2024-2026:** Any relation dated in that period, or an event dated in that period at the place;',
      },
      {
        kind: 'li',
        text: "**Tied to a third country:** The entity's country of registration, any flag of its vessels that the release gives, or the country of a direct counterparty is a country other than Russia that does not apply the coalition's sanctions. A country read only from a company's name or address does not count.",
      },
      {
        kind: 'p',
        text: 'Vessels of one management company, or failing that of one owner, form a single entity under watch. One act of designation can meet more than one condition; where no activity is observed, a new designation stands as a sign of activity: it dates an act of enforcement, not an observed flow.',
      },
      {
        kind: 'p',
        text: 'The period runs from 1 January 2024 to 31 December 2026. The count of entities under watch is 637. It is the result of one fixed calculation on the data release data-2026-11-30.1. The calculation first checks the SHA-256 hash of the release, then applies the three conditions to each entity. A second run on the same release gives the same count. An entity that the release does not hold is not counted. A date that the release gives as a claim of a relation is a date of that relation. A designation with no date takes the date of its act. Russia is the target of the sanctions, so it is not a third country. For 572 of the 637 entities under watch, each condition rests on a document of an official issuer (ADMIRALTY letter A). The calculation derives the layer of each entity under watch from its member entities, because the release gives no layer: Pay 413, Finance 7, Fight 217. The count changes with the rule: 1,323 entities if Russia counts as a third country, 574 with no country of a counterparty. An earlier count of 493 (450 entities of the record and 43 of a first list) and the figure of 416 cannot be rebuilt, because their query was not kept. In the data release, a port call carries no date (the dated calls of figure 8 come from the Global Fishing Watch file), so most entities under watch are active only by a dated designation. Figures 8 and 9 and the tanker counts of sections 2.5 and 2.6 use a record scan of 30 October 2026, LNG tankers included, and AIS port calls to 26 October 2026. These counts differ from the counts of the data release, because the scan has an earlier cut date and because the release does not count LNG tankers as tankers.',
      },
      {
        kind: 'h3',
        text: 'The ownership test',
      },
      {
        kind: 'p',
        text: 'Section 5 has two tests. The first test asks one question: can a person outside the companies apply the ownership rules of the United States, the EU and the United Kingdom to the entities under watch, from open sources? The authors wrote the method of the first test before they started the collection for this test. They add no source, no stop and no class after they know the results. The end of this section gives the method of the second test.',
      },
      {
        kind: 'p',
        text: 'The test follows the ownership chain of each entity under watch. One step goes from a company to one holder of its shares. Each step has a source, and each share has its document, the date of the document and the date of the read. The authors search the sources in this order:',
      },
      {
        kind: 'li',
        text: '**Designation texts:** The official texts of designation and their statements of reasons, cited with the entry number. They state that a party is "owned or controlled by" a second party, and sometimes they give a share.',
      },
      {
        kind: 'li',
        text: '**Company disclosures:** The annual reports and the tables of shareholders that a company publishes.',
      },
      {
        kind: 'li',
        text: '**The Russian company register:** It publishes the members of a limited company and their shares, and the sole shareholder of a joint-stock company. It does not publish the other shareholders of a joint-stock company, and it withholds the data of some companies.',
      },
      {
        kind: 'li',
        text: '**The UK register of persons with significant control:** It covers only the companies of the United Kingdom. It publishes a band of shares, not a number, and only for a holder above 25%. A holder at or below that limit does not appear in it.',
      },
      {
        kind: 'li',
        text: '**The Hong Kong companies register:** It publishes the shareholder, who is often a nominee. It does not publish the controller.',
      },
      {
        kind: 'li',
        text: '**The public ship database:** It publishes the registered owner and the manager of a vessel, and no share. The authors read it by hand, for a sample of vessels only.',
      },
      {
        kind: 'li',
        text: '**The register of another country:** The authors search it only when at least 10 entities under watch are in that country. If not, they record what the register publishes and what it does not, and the entities of that country stay at stop 6. This floor limits the cost of the search. It does not make the result more exact.',
      },
      {
        kind: 'p',
        text: 'The climb follows each holder that a source names, with no lower limit of share. A company can have more than one holder, so a chain can have more than one branch. Each branch ends at the first of six stops:',
      },
      {
        kind: 'li',
        text: '**Stop 1, the state:** A Russian state body, or a company in which Russian state bodies hold 50% or more of the shares, directly or through such companies. Each holding has a source of the order above.',
      },
      {
        kind: 'li',
        text: '**Stop 2, a designated party:** A party that the EU, OFAC or the United Kingdom has designated.',
      },
      {
        kind: 'li',
        text: '**Stop 3, a party that is not designated:** A natural person who is not designated. Or a company whose shares trade on a stock exchange and whose latest annual report shows no holder of 5% or more. Or a body or a company of another state, with the mark "other state".',
      },
      {
        kind: 'li',
        text: '**Stop 4, the register does not publish the owner:** A register was searched, and it does not publish the owner. The record gives the register, the key of the search, the date of the search and the saved page.',
      },
      {
        kind: 'li',
        text: '**Stop 5, the register holds no record of the company:** A register was searched with two keys, the registration number and the name in its original script, and it holds no record. This can be a fault of the search, so it is a different stop from stop 4.',
      },
      {
        kind: 'li',
        text: '**Stop 6, no search ended the chain:** No search was made, or a register was searched and the chain stays open. The table gives these two groups apart. This stop is counted and reported. It is never added to stop 4 or to stop 5.',
      },
      {
        kind: 'p',
        text: 'A Russian state company that is also designated ends its branch at stop 2, with the mark "state". The climb does not go above a designated holder, because the owners of that holder do not change the test. A holder is not followed a second time in one branch. A branch with no search is at stop 6, and so is a branch that a search leaves open: the register gives the shareholders only for a fee or after a sign-in, or it names a holder that the record does not hold. The first text of this section named stop 6 "not searched"; the authors named its two groups after the collection, on 12 December 2026, and this moved no entity to another stop. There is no class "other". A search with no result is a record of the search: it is not the source of a fact. The table of section 5 gives each entity one stop: the stop of highest priority among the stops of its branches. The priority is stop 2, then stops 1, 3, 4, 5 and 6. A note of section 5 gives the count of branches at each stop and, for stop 6, the count for each country.',
      },
      {
        kind: 'p',
        text: 'These rules apply to each source:',
      },
      {
        kind: 'li',
        text: 'A repeater of sanctions data or of ownership data is a cross-check and a lead. It is never the source of a share.',
      },
      {
        kind: 'li',
        text: 'A parent in the register of legal entity identifiers is an accounting parent. It is not a share.',
      },
      {
        kind: 'li',
        text: 'A fact from one party to the conflict says so in its sentence. The Russian company register is a source of a state body of one party to the conflict.',
      },
      {
        kind: 'li',
        text: 'A statement that a party is "owned or controlled by" a second party, with no share, is a step with a source. It is not a documented share.',
      },
      {
        kind: 'li',
        text: 'A band of shares stays a band, and it is a documented share. To add the holdings of two holders, the test adds the lowest values of their bands, then the highest values. If the threshold of a rule is between the lowest and the highest value, the result is "not decided" for that rule.',
      },
      {
        kind: 'li',
        text: 'Each designation has a status: in force, removed, or annulled by a court. The lists are read on the date of the data release, and each status is checked again on the date of publication.',
      },
      {
        kind: 'p',
        text: 'The test runs on each entity under watch whose documented shares reach a designated holder, through one or more steps that each have a documented share. The selection of A.3 does not use this test: it uses one rule for all regimes. It applies the three rules as section 5 states them, from the official texts in force on the date of the data release. The text gives the version and the date of each official text:',
      },
      {
        kind: 'li',
        text: '**United States:** 50% or more, held directly or indirectly. The holdings of the blocked persons are added (OFAC guidance of 13 August 2014).',
      },
      {
        kind: 'li',
        text: '**EU:** 50% or more. The holdings of the listed persons are added (EU Best Practices of 3 July 2024, point 63).',
      },
      {
        kind: 'li',
        text: '**United Kingdom:** More than 50%, held directly or indirectly by one designated holder (regulation 7 of the Russia (Sanctions) (EU Exit) Regulations 2019). The holdings of two or more designated holders are added only when a source shows a joint arrangement between them, or that one controls the rights of the other (guidance of the sanctions office, as read on 27 October 2026). If no source shows one, they are not added, and the result has the mark "joint arrangement not shown".',
      },
      {
        kind: 'p',
        text: 'The authors checked the three rules against these official texts on 12 December 2026, after the collection. The check made the words of the rules more exact, and it changed no threshold and no count.',
      },
      {
        kind: 'p',
        text: 'The rules run after the climb, from the top of a branch down to the entity under watch. Shares are never multiplied down a chain. For one rule, a company that meets the test of the rule counts as a designated holder for that rule at the next step down. The test uses shares only, because open sources rarely prove control. This is a limit of the test: the EU and the United Kingdom also count control, so a sanction can apply to a company that the share test does not reach.',
      },
      {
        kind: 'p',
        text: 'The test runs two times. The first run applies each rule with the sanctions list of its own regime: it gives the result of the share test for each regime. The second run applies each rule with the three sanctions lists together: it shows the effect of the rule alone. In the second run, the rules of the United States and of the EU, as this annex states them, give the same result, so only the rule of the United Kingdom can give a different one.',
      },
      {
        kind: 'p',
        text: 'The count of entities where the regimes give different results enters the text only if at least 30 entities under watch have documented shares that reach a designated holder, and at least 10 of them get a different result from two regimes in the first run. A result "not decided" is not a different result. The text then also gives how many of them get a different result in the second run. If the threshold is not reached, the limit is the result: open sources publish shares too rarely to apply the test from outside.',
      },
      {
        kind: 'p',
        text: 'After the collection and before the count, the authors fixed two more rules. The count of changes takes each entity under watch and each vessel that is a member of one, and it looks for the end of an owner or of a manager, or for a new one after an earlier one, within 365 days before or after the first designation. The test of the hypothesis that a chain with no documented owner protects a company compares, among the entities with a search, the entities at stop 4 or 5 with the entities at stop 1, 2 or 3: it counts how many of the three regimes designate each entity, and it gives no result when a group has fewer than 30 entities. The chains of section 5 were read in the database on 12 December 2026, after the data release that the report names: the count runs again when a data release holds them.',
      },
      {
        kind: 'p',
        text: 'The sample of vessels has 50 vessels, or all the vessels that are members of an entity under watch if they are fewer than 50. The authors put these vessels in the order of their IMO numbers and draw the sample at random, with a recorded seed, before the first read. No vessel replaces a vessel of the sample. A vessel that the ship database does not hold is at stop 5. The registered owner of a vessel is a step with a source and no share. The ship database gives no share, so the sample is not a test of the ownership rules: it shows only how often an owner can be named. The text states the size of the sample and does not apply its result to all vessels.',
      },
      {
        kind: 'p',
        text: 'Section 5.2 gives 467 entities with no search. The four main reasons cover 348 of the 467: the register or the country is not known (106); the register blocked the automated search (94); a network fault of the collection stopped the search (91); the country has fewer than 10 entities under watch, the minimum of the method (57). The sample of vessels was not read: 36 of the 37 vessels of the set are at stop 6.',
      },
      {
        kind: 'p',
        text: 'The authors name a state body and a state company. They name a designated party only in the exact words of the act, with the authority, the date and the entry number, and only when the designation is in force on the date of publication. Each other party is a count or a class. The text says "no owner documented in the sources that we searched". It never says that an owner hides.',
      },
      {
        kind: 'p',
        text: 'Each claim of section 5 must pass six tests:',
      },
      {
        kind: 'li',
        text: '**Source:** The source is an official text, a register or a company disclosure.',
      },
      {
        kind: 'li',
        text: '**Status:** The designation is in force on the date of publication, and no court annulled it.',
      },
      {
        kind: 'li',
        text: '**Origin:** The claim does not rest on one party to the conflict alone, or its sentence says so.',
      },
      {
        kind: 'li',
        text: '**Count:** The count comes again from the frozen data release, and the text states the denominator.',
      },
      {
        kind: 'li',
        text: '**Wording:** The wording describes the search, not the world.',
      },
      {
        kind: 'li',
        text: '**Use:** A later part of the report uses the claim. If none does, the claim is deleted.',
      },
      {
        kind: 'p',
        text: 'Section 5.1 gives a second test. In the first test, documented shares reach a designated holder for 6 entities, below the minimum of 30. The authors then recorded the method of a second test in a dated project record, before they started its collection. The second test asks: does each regime that freezes the assets of a designated owner also list the companies that this owner holds? These rules apply:',
      },
      {
        kind: 'li',
        text: '**Unit:** Each company or bank of the record that has an owner in the record, where the owner is a legal person with a designation in force. A facility, such as a field, a plant or a port, is an asset and not a legal person: it is not in the unit. A natural person is not in the unit, as an owner or as a company.',
      },
      {
        kind: 'li',
        text: '**Owners:** A regime counts for an owner only when the act of that regime freezes the assets of the owner. A sector measure does not count. Each owner is classed for each regime from the official list or act, before the count.',
      },
      {
        kind: 'li',
        text: '**Sources of a share:** The annual report or the financial statements of the owner or of the company, an official act that states the share, or an extract of a company register. A news article, a data aggregator and a repeater of sanctions data are leads only. Each share has its document, the date of the document, the page, the exact words and the date of the read.',
      },
      {
        kind: 'li',
        text: '**Test:** Ownership only: 50% or more for the United States and the EU, more than 50% for the United Kingdom. A holding through one or more companies counts when each step has a documented share. The shares of two owners are not added.',
      },
      {
        kind: 'li',
        text: '**Classes:** Each company has one class for each regime that freezes its owner: listed by the regime; not listed, and a documented share meets the test; not listed, and a documented share is below the test; not listed, and no share is documented in the sources that we read. The last class is counted and reported.',
      },
      {
        kind: 'li',
        text: '**Decision rule:** The count of the companies of the second class is the result, for each regime. If the count is below 20 companies in total, the text reports a small count and says that the lists cover the documented holdings. No class and no source is added after the count is known.',
      },
      {
        kind: 'li',
        text: '**Check against later events:** After the first count, the authors looked for a sale, a merger, a liquidation and a second name of each company of the result, and they read the lists again. A company whose holding ended goes out of the count. A company whose state changed stays, with a note. A company with no proof of the holding in 2026 stays with the state "not verified", and the text does not name it. This check was not in the method: the first count announced it, before a name went into the report. It can only make the result smaller.',
      },
      {
        kind: 'li',
        text: '**Naming:** A company is named only in the words of its source, with the document and its date. In this test, no natural person is named. The report does not decide the legal status of a company: only the authority of a regime or a court decides it.',
      },
      {
        kind: 'li',
        text: '**Limits:** The second test does not run on the data release: it uses the pairs of the record and the lists that were read on 14 December 2026. Section 5.4 gives its other limits.',
      },
      {
        kind: 'h3',
        text: 'Checking facts and text',
      },
      {
        kind: 'p',
        text: "The authors read and reviewed the whole report. The facts of the database go through a semi-automated verification system. AI agents collect and archive the sources, then propose each fact with the excerpt of its source. Fixed checks in code test that each excerpt appears in the archived source. A fact needs more than one independent source when the level of its source asks for it. Independent AI reviewers, with a fresh context, decide each fact in doubt; they did not propose it. In the wider database, a failed check does not block the acceptance of a fact, and other facts still wait for a check or a better source. For each fact that the report cites, a fixed check tests that the stored excerpt holds its value, both ends of its relation or the identifier that the text names. Each fact that the report cites was checked and validated: a fact with a failed or pending check is not in the report. A fact that comes only from a state body of one party to the conflict (Russia or Ukraine) carries a mark of that origin. The few facts entered by hand carry a label. The counts, shares and medians are the authors' calculations, which no review agent validates one by one. Agents distinct from the writer reviewed each part of the text and its sources. The authors did not check each fact of the database by hand. A person checked each adverse statement about a named party in this report against its original document.",
      },
      {
        kind: 'h3',
        text: 'Ethics, security and independence',
      },
      {
        kind: 'li',
        text: '**Persons:** The report and the database name a natural person when a document proves who the person is and the fact stated: an official list, a register, a company statement or a court document. No personal address, telephone number or e-mail is collected.',
      },
      {
        kind: 'li',
        text: '**Contact:** No subject was contacted before publication, because the report uses public information only. Each page and each data file gives an address to report an error or to reply.',
      },
      {
        kind: 'li',
        text: '**AI:** Language models were used for four tasks only: tagging the sources, the verification loops, help with drafting and translation, and the search for blind spots. Their providers read the full text of the stored documents.',
      },
      {
        kind: 'li',
        text: '**Independence:** The authors are solely responsible for the content and conclusions presented. The database and its website are an independent project of the authors: they are not part of this publication, and the funder of the report did not review them. Claims of the GUR remain attributed to it.',
      },
      {
        kind: 'li',
        text: '**Licence:** This report is under CC BY 4.0, except figure 8 (CC BY-NC 4.0): name the authors, link the licence and mark each change.',
      },
    ],
    notes: [
      {
        id: '129',
        text: '@uk-mod-jdp, paras 3.39–3.40 and table 3.1',
      },
    ],
  },
];

// English text of the figures, keyed by their number in the French publication: fig1 and fig2
// content, panel titles, notes, and English labels for the French strings of
// data/publication-figures.json. {x} marks a value read from the data. On the page, key 9 is
// figure 10 (the settlement currencies), key 10 is figure 11 (CHP goods) and key 11 is the routes
// figure, which has no number in the final text.
export const figureTexts = {
  fig1: {
    layers: [
      {
        k: 'Pay',
        d: 'earn the foreign currency that pays for the war',
        items: [
          'Oil and gas ports and pipelines',
          'Tankers, including designated vessels',
          'Buyer countries',
        ],
      },
      {
        k: 'Finance',
        d: 'move the money',
        items: [
          'Russian and foreign banks',
          'Payment agents, SPFS',
          'Crypto-assets and backed tokens',
        ],
      },
      {
        k: 'Fight',
        d: 'import the components, produce the weapons',
        items: [
          'Dual-use and critical goods',
          'From the component to the factory',
          'Designated arms factories',
        ],
      },
    ],
    conditions: [
      {
        letter: 'a',
        title: 'Exposed to sanctions',
        text: 'designated, or owned 50% or more by a designated person',
      },
      {
        letter: 'b',
        title: 'Active in 2024-2026',
        text: 'a fact dated in that period',
      },
      {
        letter: 'c',
        title: 'Tied to a third country',
        text: 'its country or a direct counterparty outside Russia and the coalition',
      },
    ],
    arrows: [
      {
        from: 'Pay',
        to: 'Finance',
        lines: ['revenue', 'in foreign currency'],
      },
      {
        from: 'Finance',
        to: 'Fight',
        lines: ['pays for the', 'imports'],
      },
      {
        from: 'Pay',
        to: 'Fight',
        lines: ['taxes fund', 'arms orders'],
      },
    ],
  },
  fig2: {
    events: [
      {
        date: '2014-02',
        actor: 'WAR',
        title: 'Invasion of Crimea',
        detail: '',
      },
      {
        date: '2014-03-17',
        actor: 'EU',
        title: 'Crimea',
        detail: 'assets frozen',
      },
      {
        date: '2014-07-31',
        actor: 'EU',
        title: 'Sectoral sanctions',
        detail: 'banks, oil, dual use',
      },
      {
        date: '2022-02-24',
        actor: 'WAR',
        title: 'Invasion of Ukraine',
        detail: '',
      },
      {
        date: '2022-06-03',
        actor: 'EU',
        title: 'Oil embargo',
        detail: 'crude by sea',
      },
      {
        date: '2022-12-05',
        actor: 'COAL',
        title: 'Price cap',
        detail: '$60 a barrel',
      },
      {
        date: '2023-02-05',
        actor: 'COAL',
        title: 'Oil products',
        detail: 'embargo and caps',
      },
      {
        date: '2023-10-12',
        actor: 'US',
        title: 'Cap enforcement',
        detail: 'shipowners designated',
      },
      {
        date: '2025-02-25',
        actor: 'EU',
        title: 'Ports banned',
        detail: 'Primorsk, Novorossiysk, Ust-Luga',
      },
      {
        date: '2025-09-03',
        actor: 'EU',
        title: 'Cap lowered',
        detail: '$47.6 a barrel',
      },
      {
        date: '2025-10-22',
        actor: 'US',
        title: 'Rosneft and Lukoil',
        detail: 'designated',
      },
      {
        date: '2026-02-01',
        actor: 'EU',
        title: 'Cap lowered',
        detail: '$44.1 a barrel',
      },
      {
        date: '2026-04-24',
        actor: 'EU',
        title: 'New ports sanctioned',
        detail: 'Tuapse, Murmansk',
      },
    ],
    legend: {
      EU: 'European Union',
      US: 'United States (OFAC)',
      COAL: 'coalition (price cap)',
      WAR: 'war',
    },
  },
  figures: {
    '1': {
      panels: [],
      note: '',
      labels: {
        Payer: 'Pay',
        'gagner les devises qui paient la guerre':
          'earn the foreign currency that pays for the war',
        Financer: 'Finance',
        'faire circuler l’argent': 'move the money',
        Combattre: 'Fight',
        'importer les composants, produire les armes': 'import the components, produce the weapons',
        'Ports et oléoducs du pétrole et du gaz': 'Oil and gas ports and pipelines',
        'Pétroliers, dont des navires désignés': 'Tankers, including designated vessels',
        'Pays acheteurs': 'Buyer countries',
        'Banques russes et étrangères': 'Russian and foreign banks',
        'Agents de paiement, SPFS': 'Payment agents, SPFS',
        'Cryptoactifs et jetons adossés': 'Crypto-assets and backed tokens',
        'Biens à double usage et critiques': 'Dual-use and critical goods',
        'Du composant à l’usine': 'From the component to the factory',
        'Usines d’armement désignées': 'Designated arms factories',
        recettes: 'revenue',
        'en devises': 'in foreign currency',
        'paie les': 'pays for the',
        importations: 'imports',
        'voie du budget : les taxes remplissent le budget, qui commande des armes aux usines russes':
          'budget path: taxes fill the budget, which orders weapons from Russian factories',
        'Exposé aux sanctions': 'Exposed to sanctions',
        'désigné, ou détenu à 50 % ou plus par une personne désignée':
          'designated, or owned 50% or more by a designated person',
        'Actif en 2024-2026': 'Active in 2024-2026',
        'production, transit ou désignation nouvelle, datés': 'a fact dated in that period',
        'Passe par un pays tiers': 'Tied to a third country',
        'siège, pavillon ou contrepartie hors de la coalition':
          'its country or a direct counterparty outside Russia and the coalition',
      },
    },
    '2': {
      panels: [],
      note: '',
      labels: {
        'Union européenne': 'European Union',
        'États-Unis (OFAC)': 'United States (OFAC)',
        'coalition (plafond de prix)': 'coalition (price cap)',
        guerre: 'war',
        Crimée: 'Crimea',
        'avoirs gelés': 'assets frozen',
        'Sanctions sectorielles': 'Sectoral sanctions',
        'banques, pétrole, double usage': 'banks, oil, dual use',
        'Invasion de l’Ukraine': 'Invasion of Ukraine',
        'Embargo pétrolier': 'Oil embargo',
        'brut par mer': 'crude by sea',
        'Plafond de prix': 'Price cap',
        '60 $ le baril': '$60 a barrel',
        'Produits pétroliers': 'Oil products',
        'embargo et plafonds': 'embargo and caps',
        'Contrôle du plafond': 'Cap enforcement',
        'armateurs désignés': 'shipowners designated',
        'Ports interdits': 'Ports banned',
        'Primorsk, Novorossiisk, Oust-Louga': 'Primorsk, Novorossiysk, Ust-Luga',
        'Plafond abaissé': 'Cap lowered',
        '47,6 $ le baril': '$47.6 a barrel',
        'Rosneft et Lukoil': 'Rosneft and Lukoil',
        désignés: 'designated',
        '44,1 $ le baril': '$44.1 a barrel',
        'Nouveaux ports': 'New ports sanctioned',
        'Touapsé, Mourmansk': 'Tuapse, Murmansk',
      },
    },
    '3': {
      panels: [
        {
          id: 'a',
          title: 'Russian exports by buyer',
          unit: 'billion dollars',
        },
        {
          id: 'b',
          title: 'Crude bought from Russia',
          unit: 'million tonnes',
        },
      ],
      note: 'Mirror data, reported by the buyer country. Coalition (a): EU, United States, United Kingdom, Japan, South Korea, Switzerland, Norway; EU (b): the 27 member states. Crude of Turkey: CREA estimate; China 2023: Comtrade estimate.',
      labels: {
        'a. Exportations russes par acheteur': 'a. Russian exports by buyer',
        'milliards de dollars': 'billion dollars',
        'b. Brut acheté à la Russie': 'b. Crude bought from Russia',
        'millions de tonnes': 'million tonnes',
        invasion: 'invasion',
        'point vide : estimation (autre mesure que la douane)':
          'hollow point: estimate (a measure other than customs)',
        Chine: 'China',
        Inde: 'India',
        Turquie: 'Turkey',
        Kazakhstan: 'Kazakhstan',
        Coalition: 'Coalition',
        UE: 'EU',
      },
    },
    '4': {
      panels: [
        {
          id: 'a',
          title: 'Brent, Urals and the price cap',
          unit: 'dollars per barrel',
        },
      ],
      note: 'Urals: monthly average price used for the Russian mineral extraction tax. Brent: monthly price of the World Bank. The blue area is the gap between the two; it also includes quality and freight. Cap: maximum price, set by the EU, of a Russian crude transported or insured by a coalition company.',
      labels: {
        'dollars par baril': 'dollars per barrel',
        'plafond {v} $': 'cap ${v}',
        ' (5 déc. 2022)': ' (5 Dec. 2022)',
        Brent: 'Brent',
        Oural: 'Urals',
        'prix de l’Oural non publié': 'Urals price not published',
        'pour dix mois de 2023': 'for ten months of 2023',
        'Rosneft et Lukoil désignés': 'Rosneft and Lukoil designated',
        'janv. {year}': 'Jan. {year}',
      },
    },
    '5': {
      panels: [
        {
          id: 'a',
          title: 'Share of oil and gas in revenue',
          unit: '%',
        },
        {
          id: 'b',
          title: 'Oil and gas revenue, and defence',
          unit: 'trillion 2021 roubles',
        },
      ],
      note: 'Constant prices: values divided by the GDP deflator (base 2021). Defence: section “National defence” of the budget; the ministry no longer publishes the detail since 2022; 2022 according to Reuters; 2023 and 2024: SIPRI estimates; 2025: planned budget.',
      labels: {
        'a. Part du pétrole et du gaz dans les recettes': 'a. Share of oil and gas in revenue',
        'b. Recettes du pétrole et du gaz, et défense': 'b. Oil and gas revenue, and defence',
        'billions de roubles de 2021': 'trillion 2021 roubles',
        invasion: 'invasion',
        année: 'year',
        'janv.-sept.': 'Jan.-Sept.',
        'janv.-sept. 2025 : {v} %': 'Jan.-Sept. 2025: {v}%',
        'Pétrole et gaz': 'Oil and gas',
        'Défense (prévu)': 'Defence (estimate or plan)',
        Défense: 'Defence',
        'année entière': 'full year',
        'janvier-septembre (2026 provisoire)': 'January-September (2026 provisional)',
        'point vide : estimation ou budget prévu ; 2022 d’après Reuters':
          'hollow point: 2023 and 2024: SIPRI estimates; 2025: planned budget. 2022 according to Reuters',
      },
    },
    '6': {
      panels: [
        {
          id: 'a',
          title: 'Traffic of the oil ports',
          unit: 'all cargo, index 2021 = 100',
        },
        {
          id: 'b',
          title: 'January-April 2026 / January-April 2025',
          unit: 'change in %',
        },
        {
          id: 'c',
          title: '',
          unit: '',
        },
      ],
      note: 'Novorossiysk includes the CPC terminal (mostly Kazakh oil). Tuapse: no figure for 2014 and 2015.',
      noteB:
        '“Shadow fleet” and “IG” (insurance by a club of the International Group) are KSE categories, not designations; the small coalition fleet without IG insurance is not shown.',
      labels: {
        'a. Trafic des ports pétroliers': 'a. Traffic of the oil ports',
        'toutes marchandises, indice 2021 = 100': 'all cargo, index 2021 = 100',
        'embargo de l’UE': 'EU embargo',
        'b. Janvier-avril 2026 / janvier-avril 2025': 'b. January-April 2026 / January-April 2025',
        'variation en %': 'change in %',
        Primorsk: 'Primorsk',
        'Oust-Louga': 'Ust-Luga',
        'Novorossiisk (avec CPC)': 'Novorossiysk (incl. CPC)',
        Touapsé: 'Tuapse',
        'Tous les ports : brut': 'All ports: crude oil',
        'Tous les ports : produits': 'All ports: oil products',
        'Tous les ports : toutes marchandises': 'All ports: all cargo',
        'embargo (UE)': 'embargo (EU)',
        'ports interdits': 'ports banned',
        '« Flotte fantôme »': '“Shadow fleet”',
        'Assurés IG': 'IG-insured',
      },
    },
    '7': {
      panels: [
        {
          id: 'a',
          title: 'Seaborne oil, January 2026',
          unit: 'thousand barrels per day (kb/d)',
        },
      ],
      note: '“Other countries” is a balance calculated by the authors.',
      labels: {
        'a. Pétrole par mer, janvier 2026': 'a. Seaborne oil, January 2026',
        'milliers de barils par jour (kb/j)': 'thousand barrels per day (kb/d)',
        'Chaque bande relie deux colonnes voisines : aucune source ne relie une catégorie de flotte à un acheteur.':
          'Each band links two neighbouring columns: no source links a fleet category to a buyer.',
        'BASSIN DE CHARGEMENT': 'LOADING BASIN',
        'FLOTTE (CATÉGORIE KSE)': 'FLEET (KSE CATEGORY)',
        PRODUIT: 'PRODUCT',
        ACHETEUR: 'BUYER',
        '{v} kb/j': '{v} kb/d',
        '{v} % désignés (CREA)': '{v}% designated (CREA)',
        'Brut · Baltique': 'Crude · Baltic',
        'Brut · mer Noire': 'Crude · Black Sea',
        'Brut · Pacifique': 'Crude · Pacific',
        'Brut · Arctique': 'Crude · Arctic',
        'Produits · Baltique': 'Products · Baltic',
        'Produits · mer Noire': 'Products · Black Sea',
        'Produits · Pacifique': 'Products · Pacific',
        'Produits · Arctique': 'Products · Arctic',
        '« Flotte fantôme »': 'Shadow fleet',
        'Assurés IG': 'IG-insured',
        'Coalition, sans assurance IG': 'Coalition, no IG cover',
        'Brut par mer': 'Seaborne crude',
        'Produits par mer': 'Seaborne products',
        Chine: 'China',
        Inde: 'India',
        Turquie: 'Turkey',
        Singapour: 'Singapore',
        Brésil: 'Brazil',
        'Autres pays': 'Other countries',
        'Destination inconnue': 'Unknown destination',
      },
    },
    '9': {
      panels: [
        {
          id: 'a',
          title: 'Exports',
          unit: '%',
        },
        {
          id: 'b',
          title: 'Imports',
          unit: '%',
        },
      ],
      note: 'Currencies of “unfriendly” countries: “unfriendly countries” is the term of the Russian government (list 430-r); the series adds up the currencies of these countries. Shares of all settlements, in %.',
      labels: {
        Rouble: 'Rouble',
        'Autres devises': 'Other currencies',
        'Devises de pays « inamicaux »': 'Currencies of “unfriendly” countries',
        'a. Exportations': 'a. Exports',
        'b. Importations': 'b. Imports',
      },
    },
    '10': {
      panels: [
        {
          id: 'a',
          title: '',
          unit: 'million dollars',
        },
      ],
      note: 'Mirror data, reported by the seller country: minimums, because partners stopped reporting (Kazakhstan since February 2024, Thailand since February 2025, according to the KSE). CHP goods: 55 six-digit codes of the Harmonized System.',
      labels: {
        'millions de dollars': 'million dollars',
        'décret 14114 (22 déc. 2023)': 'Executive Order 14114 (22 Dec. 2023)',
        'Au-dessus de chaque barre : part de la Chine et de Hong Kong.':
          'Above each bar: share of China and Hong Kong.',
        Coalition: 'Coalition',
        Chine: 'China',
        'Hong Kong': 'Hong Kong',
        'Neuf pays tiers': 'Nine third countries',
      },
    },
    '11': {
      panels: [],
      note: 'The widths count the chains (one chain = 1, shared between its routes), not a volume or a value: these are investigated cases, not shares of trade. {F.doc} of the {F.routes * 3} steps are documented (documented links and Ukrainian government source). The {F.chains} chains shown follow {F.routes} routes, that is {F.routes * 3} links (three per route). Undocumented passage: the two steps are documented, not the passage from one to the other. {F.chains} of the {F.all} chains recorded are shown. A route is not a sale by the manufacturer.',
      labels: {
        'liens documentés ({n}, dont {m} sans l’intermédiaire étranger)':
          'documented links ({n}, of which {m} without the foreign intermediary)',
        'documentés par une source du gouvernement ukrainien seulement ({n})':
          'documented by a Ukrainian government source only ({n})',
        'piste ({n})': 'lead ({n})',
        'passage non documenté ({n})': 'undocumented passage ({n})',
        'FABRICANT DU COMPOSANT': 'COMPONENT MANUFACTURER',
        INTERMÉDIAIRE: 'INTERMEDIARY',
        ACHETEUR: 'BUYER',
        'USAGE FINAL': 'END USE',
        '(pays)': '(country)',
        'États-Unis': 'United States',
        Chine: 'China',
        UE: 'EU',
        Suisse: 'Switzerland',
        'Royaume-Uni': 'UK',
        Iran: 'Iran',
        Taïwan: 'Taiwan',
        'Non nommé': 'Not named',
        'Hong Kong': 'Hong Kong',
        'Asie centrale': 'Central Asia',
        Europe: 'Europe',
        Turquie: 'Turkey',
        'Émirats arabes unis': 'United Arab Emirates',
        'Aucun (achat direct)': 'None (direct purchase)',
        'Importateur ou négociant': 'Importer or trader',
        'Producteur de sous-systèmes': 'Subsystem producer',
        'Producteur iranien, nord-coréen': 'Iranian or North Korean producer',
        'Agent d’achat': 'Procurement agent',
        Drones: 'Drones',
        Missiles: 'Missiles',
        'Bombes guidées': 'Guided bombs',
        'Autre, non précisé': 'Other, not stated',
      },
    },
    '12': {
      panels: [],
      note: '',
      labels: {},
    },
  },
  dataLabels: {
    'Pavillon russe à la désignation, escales continues':
      'Russian flag at designation, calls continue',
    'Pavillon changé avant la désignation': 'Flag changed before designation',
    'Pavillon changé après la désignation': 'Flag changed after designation',
    'Pavillon étranger, escales continues': 'Foreign flag, calls continue',
    'Pavillon étranger, sortie du suivi': 'Foreign flag, left the tracking',
    'État russe (gouvernement)': 'Russian State (government)',
    État: 'State',
    'société d’État': 'state company',
    'société d’État (flotte)': 'state company (fleet)',
    'société d’État (armement)': 'state company (arms)',
    'banque d’État': 'state bank',
    'holding d’État': 'state holding',
    'holding privée': 'private holding',
    'banque privée': 'private bank',
    'société privée': 'private company',
    'société de négoce': 'trading company',
    société: 'company',
    'actionnaire étranger': 'foreign shareholder',
    intermédiaire: 'intermediary',
    'propriétaire inconnu': 'unknown owner',
    'armateur ou gestionnaire': 'shipowner or manager',
    assureur: 'insurer',
    projet: 'project',
    'raffineur (Inde)': 'refiner (India)',
    cercle: 'circle',
    dirigeant: 'executive',
    famille: 'family',
    'famille (désignée)': 'family (designated)',
    'président (désigné)': 'president (designated)',
    privé: 'private',
    possède: 'owns',
    'possède (actionnaire)': 'owns (shareholder)',
    'possède (premier actionnaire)': 'owns (largest shareholder)',
    'possède (part achetée à Trafigura)': 'owns (stake bought from Trafigura)',
    'possède (jusqu’au 11 janvier 2023)': 'owns (until 11 January 2023)',
    'possède ou exploite': 'owns or operates',
    'possède ou exploite (selon le GUR, partie à la guerre)':
      'owns or operates (according to GUR, a party to the conflict)',
    'possède ou exploite (en partie selon le GUR, partie à la guerre)':
      'owns or operates (partly according to GUR, a party to the conflict)',
    contrôle: 'controls',
    'contrôle (filiale)': 'controls (subsidiary)',
    'contrôle (société du groupe)': 'controls (group company)',
    gère: 'manages',
    'gère des pétroliers autrefois gérés par le groupe':
      'manages tankers formerly managed by the group',
    'reçoit la gestion de pétroliers du groupe': 'receives the management of tankers of the group',
    proche: 'close associate',
    fille: 'daughter',
    'mariage (février 2013)': 'marriage (February 2013)',
    dirige: 'heads',
    cofondateur: 'co-founder',
    'lié à': 'linked to',
    'même réseau': 'same network',
    '100 % des actions avec droit de vote': '100% of the voting shares',
    '50 % (52,32 % des droits de vote, ministère des Finances)':
      '50% (52.32% of the voting rights, Ministry of Finance)',
    'majorité, non chiffrée par la source': 'majority, not quantified by the source',
    'non chiffré': 'not quantified',
    '100 %': '100%',
    '40,40 %': '40.40%',
    '10,97 %': '10.97%',
    '38,37 %': '38.37%',
    '19,75 %': '19.75%',
    '18,46 %': '18.46%',
    '9,60 %': '9.60%',
    '95,68 %': '95.68%',
    '27,99 %': '27.99%',
    '21,90 %': '21.90%',
    '8,03 %': '8.03%',
    '4,79 %': '4.79%',
    '49,13 %': '49.13%',
    '49,8 %': '49.8%',
    '60 %': '60%',
    '10 %': '10%',
    '25 % + 1 action': '25% + 1 share',
    '75 % moins une action': '75% minus one share',
    'actionnaire unique': 'sole shareholder',
    'grand actionnaire, non chiffré': 'major shareholder, not quantified',
    'majorité, avec L. Mikhelson': 'majority, with L. Mikhelson',
    'majorité, avec G. Timtchenko': 'majority, with G. Timchenko',
    'actionnaire, non chiffré': 'shareholder, not quantified',
    'environ 38 % en 2013': 'about 38% in 2013',
    '14,39 % en direct (2022)': '14.39% direct (2022)',
    'dont 17 % supplémentaires achetés à G. Timtchenko (part totale non chiffrée)':
      'of which a further 17% bought from G. Timchenko (total stake not quantified)',
    'structure jamais publiée en entier': 'structure never published in full',
    '12 navires': '12 vessels',
    '10 navires': '10 vessels',
    '9 navires': '9 vessels',
    '8 navires': '8 vessels',
    '7 navires': '7 vessels',
    '6 navires': '6 vessels',
    'fait du record': 'fact of the record',
    'fait du record ; part proposée (cette session)':
      'fact of the record; stake proposed (this session)',
    'proposé (autre session)': 'proposed (other session)',
    'proposé (cette session)': 'proposed (this session)',
    'proposé (cette session) (part de 17 % : document stocké, non proposé)':
      'proposed (this session) (17% stake: document stored, not proposed)',
    validé: 'validated',
    'document stocké, non proposé (pas un fait du record : aucun propriétaire à nommer)':
      'document stored, not proposed (not a fact of the record: no owner to name)',
    'propriétaire non publié': 'owner not published',
    'propriétaire non nommé': 'owner not named',
    Rosimouchtchestvo: 'Rosimushchestvo',
    'Gazfond (fonds de pension)': 'Gazfond (pension fund)',
    Kalachnikov: 'Kalashnikov',
    '54 sociétés de négoce': '54 trading companies',
    'Hara Capital (actionnaire de Tendril depuis le 11 janvier 2023)':
      'Hara Capital (shareholder of Tendril since 11 January 2023)',
    'Alan LOUCHNIKOV (via TKH-Invest)': 'Alan Lushnikov (via TKH-Invest)',
    'Guennadi TIMTCHENKO': 'Gennady Timchenko',
    'Vladimir POUTINE': 'Vladimir Putin',
    'Iouri KOVALTCHOUK': 'Yuri Kovalchuk',
    'Leonid MIKHELSON': 'Leonid Mikhelson',
    'Kirill CHAMALOV': 'Kirill Shamalov',
    'Katerina TIKHONOVA': 'Katerina Tikhonova',
    'Arkadi ROTENBERG': 'Arkady Rotenberg',
    'Igor SETCHINE': 'Igor Sechin',
    'Nikolaï TOKAREV': 'Nikolai Tokarev',
    'Sergueï TCHEMEZOV': 'Sergei Chemezov',
    'Andreï KOSTINE': 'Andrei Kostin',
    'Vladimir BOGDANOV': 'Vladimir Bogdanov',
    'Ahmed KERIMOV': 'Ahmed Kerimov',
    'Talat SAFAROV': 'Talat Safarov',
    'Tahir GARAYEV': 'Tahir Garayev',
  },
};

// The words of the report page itself: controls, counters, panels and labels.
export const ui = {
  reportLabel: 'Research report',
  // The language of the page, and the locale of the numbers of the charts.
  lang: 'en',
  numberLocale: 'en-US',
  // The addresses of the report and of its notes in this locale, from the base of the site.
  paths: { report: '', notes: 'bibliography' },
  counters: {
    // The accessible name of the counts in the annex.
    label: 'Scale of the research',
    relations: 'Relations',
    documents: 'Documents',
    sources: 'Notes',
  },
  part: { nodes: 'Entities in this part' },
  figure: {
    name: 'Figure',
    sources: 'Sources',
    pending: 'The chart of this figure comes in a later version of the page.',
  },
  node: {
    open: 'Open the record',
    relations: 'Relations',
    documents: 'Documents',
  },
  panel: {
    close: 'Close',
    drag: 'Drag down to close',
    relations: 'Relations',
    noRelation: 'No relation joins this entity to another entity of the report.',
    neighbours: 'Neighbours',
    neighboursLabel: 'The entity and its neighbours in the report graph',
    place: 'Place',
    placeLabel: 'Position of the entity on a map',
    sources: 'Documents',
    noSource: 'No document identifier is stored for this entity.',
    record: 'Record',
    entity: 'Open the entity page',
    graph: 'Open in the graph',
  },
  note: {
    label: 'Reference',
    all: 'In the bibliography',
    // The small marker of a reference in a figure source line or beside a value.
    mark: 'src',
    documents: 'Documents of the record',
    retrieved: 'retrieved',
    // The word that opens the credit of an image.
    credit: 'Credit',
  },
  index: {
    title: 'Entities named in the report',
    // The layer of the data, and its name on the page.
    layers: [
      { layer: 'Pay', label: 'Pay' },
      { layer: 'Finance', label: 'Finance' },
      { layer: 'Fight', label: 'Fight' },
      { layer: 'Ownership', label: 'Ownership' },
    ],
  },
  bibliography: {
    title: 'Bibliography',
    back: 'Back to the report',
    label: 'Report bibliography',
    intro:
      'Each reference of the text names a source of this list, and its page, article, annex entry, table line or figure. One entry stands for each source. A legal act, a list or a press release of a government carries its own number. "Accessed" is the day the record stored the document, and "stored" gives the identifier of the stored copy, the SHA-256 hash of the file.',
    notes: 'Notes',
    accessed: 'Accessed',
    stored: 'stored',
    // The art of the report page. Each line is the credit of public/report-media/credits.json, and
    // `file` is the start of the name of the image file that it credits.
    images: {
      title: 'Images',
      items: [
        {
          credit:
            '"Crude Oil Tanker in Port Arthur, Texas" by Quintin Soloviev, CC0, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:Crude_Oil_Tanker_in_Port_Arthur,_Texas.jpg',
          file: 'crude-oil-tanker-in-port-arthur-texas',
        },
        {
          credit:
            '"1829 map of the Black Sea by the Russian Hydrographic Depot" by Russian Hydrographic Depot, public domain, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:1829_map_of_the_Black_Sea_by_the_Russian_Hydrographic_Depot.jpg',
          file: 'black-sea-map-1829',
        },
        {
          credit:
            '"Crude oil tanker Eagle San Diego" by Jordanroderick, CC0, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:Crude_oil_tanker_Eagle_San_Diego.jpg',
          file: 'crude-oil-tanker-eagle-san-diego',
        },
        {
          credit: '"1903 Baku Oil Wells" by Unknown author, public domain, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:1903_Baku_Oil_Wells.jpg',
          file: 'baku-oil-wells-1903',
        },
        {
          credit:
            '"Caucasus Novorossiysk general view Postcard 1900-1904" by Brothers Borisov Publishing House, Novorossiysk, public domain, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:Caucasus_Novorossiysk_general_view_Postcard_1900-1904.jpg',
          file: 'novorossiysk-postcard-1900-1904',
        },
        {
          credit:
            '"Russia 1771 Sestroretsk Rouble" by Russia (coin), National Numismatic Collection (image), public domain, via Wikimedia Commons',
          href: 'https://commons.wikimedia.org/wiki/File:Russia_1771_Sestroretsk_Rouble.jpg',
          file: 'sestroretsk-rouble-1771',
        },
        {
          credit:
            '"Watch, with a portrait of Alexander II, czar of Russia (r. 1855–81)", unknown maker, ca. 1860–70. The Metropolitan Museum of Art, Open Access, CC0',
          href: 'https://www.metmuseum.org/art/collection/search/207364',
          file: 'met-207364-alexander-ii-watch',
        },
        {
          credit:
            '"Chess set", Unknown maker (Russian, Kholmogory), late 18th–early 19th century. The Metropolitan Museum of Art, Open Access, CC0',
          href: 'https://www.metmuseum.org/art/collection/search/202506',
          file: 'met-202506-chess-set',
        },
      ],
    },
  },
} as const;

export const openingUi = {
  // The dithered photograph in two tones, black and the accent, as the art of the chapters.
  cover: {
    src: import.meta.env.BASE_URL + 'report-media/crude-oil-tanker-in-port-arthur-texas-dither.png',
    // The photograph itself, for a phone: the dither is too coarse at that size. A grey copy at twice
    // the width of a phone, because the page shows it in grey.
    photo:
      import.meta.env.BASE_URL + 'report-media/crude-oil-tanker-in-port-arthur-texas-phone.jpg',
  },
  partBar: { label: 'Parts of the report', of: '/' },
  // The actions of the first screen, one row. The PDF action shows only when the build copied it.
  links: {
    label: 'Report links',
    read: 'Scroll down to read',
    pdf: 'Download the report',
    // The three ways into the record, with equal weight.
    map: 'Map',
    graph: 'Graph',
    data: 'Data',
  },
  summary: {
    // The plate of the summary head on a wide screen: an old chart of the Black Sea, in two tones.
    art: import.meta.env.BASE_URL + 'report-media/black-sea-map-1829-dither.png',
    // The figure of the settlement currencies: the rouble line of the export panel. It sits under
    // the finding of note 4 (2021 and 2025 only), and cites note 57 of that figure (figure 10),
    // which covers 2019-2025.
    chart: {
      title: 'Exports settled in roubles',
      label: 'Exports settled in roubles, percentage of export settlements, by year',
      unit: '% of export settlements',
      period: '2019-2025',
      source: 'Source: Bank of Russia (2026).',
      finding: '4',
      note: { part: 'finance', id: '57' },
      marked: [2021, 2025],
    },
    // One entry for each list item, with the note of that item. A number comes from the item
    // text; words, when given, are written exactly as in the item.
    values: [
      { words: '637', note: '' },
      { words: '', note: '1' },
      { words: '$19 to $27', note: '' },
      { words: '18.5%', note: '3' },
      { words: '', note: '4' },
      { words: '', note: '5' },
      { words: '', note: '2' },
      { words: '55 companies', note: '' },
    ],
  },
  introduction: {
    // The art of the chapter opening, a photograph that the break draws in ASCII.
    art: import.meta.env.BASE_URL + 'report-media/crude-oil-tanker-eagle-san-diego.jpg',
  },
} as const;

export const methodUi = {
  layers: {
    label: 'Layers',
    open: 'Open the entities of the page data',
    conditions: 'Three conditions of an entity under watch',
  },
  timeline: {
    label: 'Sanctions, 2014-2026',
    // Quoted from the text of the part.
    period: '2024-2026',
    gap: '2015-2021: no event in this figure',
    actors: { COAL: 'COALITION', US: 'OFAC' } as Readonly<Partial<Record<string, string>>>,
    cursor: 'Time cursor: event',
    table: 'Events, as a table',
    date: 'Date',
    event: 'Event',
  },
} as const;

export const payUi = {
  image: import.meta.env.BASE_URL + 'report-media/baku-oil-wells-1903.jpg',
  estimate: 'Hollow point: estimate (a measure other than customs)',
  crossingNote: 'Ring: where one line goes below another, between two year-end values.',
  // The mark where a line of the old buyers goes below a line of a new buyer.
  crossing: '{a} below {b}',
  // The data table of figure 3.
  table: 'Values of all years',
  f4: {
    label: 'Brent price, Urals price and EU price cap, monthly',
    // The note of figure 4, with the shaded area of this chart in place of a colour name.
    note: 'Urals: monthly average price used for the Russian mineral extraction tax. Brent: monthly price of the World Bank. The shaded area is the gap between the two; it also includes quality and freight. Cap: maximum price, set by the EU, of a Russian crude transported or insured by a coalition company.',
    // Each card quotes the text of the part: the first cap, the cap and the fleet, then the gap
    // after the designation of Rosneft and Lukoil.
    steps: [
      {
        text: 'Since December 2022, a coalition company can no longer carry, insure or finance Russian crude sold above a price cap (figure 4)[^23].',
      },
      {
        text: 'Above the cap, Urals travels mostly on ships and with insurers outside the coalition. The cap does not bind them (section 2.5)[^26].',
      },
      {
        text: 'From August 2023 to October 2025, Urals was worth $10 to $16 less than Brent in each month. Since November 2025, after OFAC designated [[N-P026|Rosneft]] and [[N-P030|Lukoil]][^28] and several Indian refiners stopped buying[^29], it has been worth $19 to $27 less[^30].',
      },
    ],
    // The slider under the chart: a line that the reader moves. It is not a cap and not a model.
  },
} as const;

export const portsFleetUi = {
  // The art of the opening: a postcard of the port of Novorossiysk, drawn in ASCII.
  art: import.meta.env.BASE_URL + 'report-media/novorossiysk-postcard-1900-1904.jpg',
  // The link to the chain mode of the map: the oil goes from the field to the port of exit.
  chain: {
    open: 'Open the oil chain on the globe',
    hint: 'From the oil field to the pipeline, the refinery, the terminal and the port of exit. The map of the GAB record opens full screen.',
  },
  map: {
    label: 'Map of the oil export terminals of the report',
    named: 'Named in this step',
    other: 'Other terminal of the report',
    ban: 'EU ban on transactions with the port: start date at each port',
    banDates: {
      'N-P001': 'February 2025',
      'N-P002': 'February 2025',
      'N-P005': 'February 2025',
      'N-P011': 'April 2026',
      'N-P009': 'April 2026',
      'N-P012': 'July 2026',
    },
    pacific: 'Crude export ports on the Baltic, the Black Sea and the Pacific',
    change: 'Traffic, January-April 2026 / January-April 2025, change in %',
    throughput: 'Circle area: all-cargo traffic in',
    visits: {
      label: 'AIS port visits of the tankers named in this report, GFW, query date',
      powered: 'Powered by Global Fishing Watch.',
      counted: 'Port visits:',
      by: 'visits by',
      listed: 'listed tankers',
      of: 'of the',
      sources: 'Sources of this map',
      port: 'Port',
      count: 'Visits',
      tankers: 'Tankers',
      table: 'The port visits, as a table',
      limit: 'A presence in port, not a loading.',
      range: '{from} to {to}',
    },
    flows: 'Seaborne crude by loading basin and fleet, January 2026, kb/d',
    open: 'Open the record of',
    data: 'Data:',
    basemap: 'Basemap:',
    // The dates of the ban step come from the text of the part. The Pacific step has no note.
    banSource: 'Dates: text of the report, note 42 (February 2025 to July 2026)',
    schematic:
      'Schematic: each column stands above its sea and gives the basin total, not the volume of a terminal.',
    fleetTags: {
      'Shadow fleet': 'shadow fleet',
      'IG-insured': 'IG',
      'Coalition, no IG cover': 'coalition',
    },
  },
  traffic: {
    embargoDate: 'Dec. 2022',
    cTitle: 'c. Seaborne crude by fleet category',
    cUnit: 'kb/d',
    // The three ports that the EU bans from February 2025, as figure 1 names them.
    bannedPorts: 'Primorsk, Ust-Luga, Novorossiysk',
  },
  flows: {
    table: 'Values of the chart',
    from: 'From',
    to: 'To',
    value: 'Value',
    state: 'State',
  },
  // The table of figure 8: one row for each series of the data.
  calls: {
    item: 'Item',
    value: 'Tankers',
    euPort: 'EU or UK port',
  },
  lives: {
    period: '6 months before to 24 months after each designation',
    lost: 'designated tankers, one dot each',
    after: 'Port call after the designation',
    label:
      'Timeline of {n} designated ships, from 6 months before to 24 months after their designation',
    // The data table of the timeline.
    table: {
      summary: 'Values of the timeline',
      ship: 'Ship',
      group: 'Profile',
      ids: 'AIS identity: flag, days from the designation',
      before: 'Port calls before',
      after: 'Port calls after',
      span: '{flag} {from} to {to}',
      kinds: { R: 'Russian', O: 'other', E: 'EU' },
    },
  },
  waves: {
    regimes: { EU: 'EU', UK: 'UK', OFAC: 'OFAC' },
    filters: 'Regimes shown',
    aTitle: 'a. New designations, by quarter',
    aUnit: 'a tanker designated by two regimes counts twice',
    aLabel: 'New designations of tankers per quarter, by regime',
    earlier: '{n} designations before 2022 are not drawn.',
    bTitle: 'b. Tankers, by the regimes that designate them',
    bUnit: 'each tanker counts once',
    tankers: '{n} tankers designated by the regimes shown',
    none: 'No regime is shown. Select EU, UK or OFAC.',
    quarter: 'Quarter',
    partialRow: '{q}, to {date}',
    partial: 'Dashed column: {q}, designations to {date} only.',
  },
} as const;

export const financeUi = {
  image: import.meta.env.BASE_URL + 'report-media/sestroretsk-rouble-1771.jpg',
  figure: {
    stepLabel: 'Rouble share of settlements',
    exports: 'Exports',
    imports: 'Imports',
    tableCaption: 'Data of figure 10, percentage of total',
    year: 'Year',
    inspect: 'Shares of one year',
  },
  relays: { label: 'Payment relays' },
} as const;

export const fightUi = {
  image: import.meta.env.BASE_URL + 'report-media/met-207364-alexander-ii-watch.jpg',
  suppliers: {
    a: 'a. By reporting country',
    b: 'b. Nine third countries',
    bScale: 'One scale for the nine countries: the tallest bar is {max}.',
    year: 'Year',
    country: 'Reporting country',
    noValue: 'Hatch: no declared value',
    noValueShort: 'n/d',
    sanctionYear: 'Band: 2023, the year of Executive Order 14114',
    // The names of the nine third countries of the data, in the words of the page.
    countries: {
      Kazakhstan: 'Kazakhstan',
      Kyrgyzstan: 'Kyrgyzstan',
      Armenia: 'Armenia',
      Türkiye: 'Türkiye',
      'United Arab Emirates': 'United Arab Emirates',
      India: 'India',
      Malaysia: 'Malaysia',
      Thailand: 'Thailand',
      'Viet Nam': 'Viet Nam',
    } as Readonly<Partial<Record<string, string>>>,
  },
  chain: {
    title: 'From the brand to the weapon',
    step: 'Step',
    mapLabel: 'Map of the places named by the step in view',
    openSite: 'Open the record of the site',
    imports:
      'Russian imports of CHP battlefield goods, January–October 2023, share of the value in %',
    brands:
      'Russian imports of goods of these brands, 2023, million USD (KSE, 2024). A brand is not the seller.',
    document: 'Document',
    page: 'p.',
    source: 'Source',
    routesTitle: 'From the manufacturer to the intermediary',
    buyersTitle: 'From the intermediary to the weapon',
    byIntermediary: 'Chains by intermediary',
    byBuyer: 'Chains by buyer',
    byUse: 'Chains by end use',
    sites: 'Fight entities with a known site',
    states: 'Line: documented. Dash: lead. Dots: no source found.',
    stepsByState: 'Steps of the routes, by state',
    chinaShare: 'China, Hong Kong: share of the value',
    kse: {
      text: 'KSE Institute, "Challenges of Export Controls Enforcement", January 2024',
      url: 'https://kse-ua-prod-media.fra1.digitaloceanspaces.com/wp-content/uploads/2024/01/Challenges-of-Export-Controls-Enforcement.pdf',
    },
    record: 'Record',
    siteCount: '{n} sites on the map',
    flowColumns: [
      'Country of the component manufacturer',
      'Country of the intermediary',
      'Buyer',
      'End use',
    ],
    flowText:
      'Each band is a set of chains. Its width counts chains, on one scale for the four columns. China and Hong Kong carry the accent.',
    unitChains: 'Chains',
    // A reference line of the map, for orientation only.
    urals: 'Urals',
    russia: 'Russia',
    // The unit of the chain counts, as the note of the routes figure gives it: a count can have decimals.
    chainUnit: 'one chain = 1, shared between its routes',
    arcNote:
      'Map: arcs join the country of manufacture to the country of the intermediary. Chains with the same country or no named country are not drawn: the arcs carry {drawn} of the {all} chains.',
    unplaced: 'Map: a group with no single place is not drawn.',
    // The columns of the data table of the routes flow.
    from: 'From',
    to: 'To',
    fromTo: '{a} to {b}',
    // The names of the chain data (stages, groups, places, routes) in the words of the page. A name
    // that is not here shows as the data writes it.
    dataNames: {} as Readonly<Partial<Record<string, string>>>,
    routeTable: 'All the routes of the map, as a table',
    routeColumns: ['Country of manufacture', 'Country of the intermediary', 'State', 'Chains'],
    // The states of the routes data, for the cells of the route table.
    stateWords: {
      documented: 'documented',
      'documented (Ukrainian government source only)':
        'documented (Ukrainian government source only)',
      'documented (Russian importer named; foreign intermediary not named)':
        'documented (Russian importer named; foreign intermediary not named)',
      lead: 'lead',
      'no source found': 'no source found',
    },
  },
  // The routes of the components: a figure of the page with no number, because the final text
  // has no such figure. Its notes are the notes of the final text on the teardowns and the lists.
  routes: {
    title: 'Routes of the foreign components of Russian weapons',
    sources: 'RUSI, CAR, IISS; US and Ukrainian authorities; press[^91][^93].',
  },
} as const;
// The words of the ownership part and of its figure 12. The names of stops 1 to 5 are the words of
// the method annex. A class of reason has the name that the data file of the figure gives it.
export const ownershipUi = {
  image: import.meta.env.BASE_URL + 'report-media/met-202506-chess-set.jpg',
  figure: {
    layers: 'Layer',
    layerNames: { All: 'All layers', Pay: 'Pay', Finance: 'Finance', Fight: 'Fight' },
    tableLayers: { All: 'All', Pay: 'Pay', Finance: 'Finance', Fight: 'Fight' },
    of: '{n} of {total}',
    unit: 'One square is one entity under watch. Each entity has one stop.',
    legend: 'Legend',
    marks: {
      documented: 'An owner is documented',
      register: 'A register was searched, and it gives no owner',
      open: 'A register was searched, and the chain stays open',
      none: 'No search was made',
    },
    stops: [
      'Stop 1, the state',
      'Stop 2, a designated party',
      'Stop 3, a party that is not designated',
      'Stop 4, the register does not publish the owner',
      'Stop 5, the register holds no record of the company',
      'Stop 6, no search ended the chain',
    ],
    groups: {
      searched: 'A register was searched, and the chain stays open',
      notSearched: 'No search was made',
    },
    classes: {
      searched_shareholders_need_a_fee_or_a_sign_in:
        'The register gives the shareholders only for a fee or after a sign-in',
      searched_owner_is_a_person_that_the_record_does_not_hold:
        'The register names a natural person, and the record does not hold this owner',
      searched_other_reason: 'Other reason',
      register_refused_the_tool: 'The register refused the tool (CAPTCHA or bot filter)',
      register_did_not_answer: 'The register did not answer (network fault of the collection)',
      register_or_country_unknown: 'The register or the country is not known',
      country_below_the_floor: 'The country has fewer than 10 entities under watch',
      register_needs_a_fee_or_a_sign_in: 'The register needs a fee or a sign-in',
      vessel: 'The entity is a vessel, not a company',
      no_identifier: 'The record holds no registration number',
      open_list_only:
        'Only the open list of the register was read, and it does not hold the company',
      register_not_tried: 'The register of the country or of the free zone was not tried',
      owner_named_and_not_searched: 'A source names one owner, and no search was made above it',
      natural_person: 'The entity is a natural person',
      other_reason: 'Other reason',
      no_reason_recorded: 'No reason is recorded',
    },
    table: 'Where the chains end, by layer',
    stop: 'Stop',
    total: 'Entities under watch',
    part: 'Of stop 6',
    classTable: 'The entities at stop 6 by reason and by layer, as a table',
    reason: 'Reason',
    atStop6: 'Entities at stop 6',
  },
} as const;

export const closingUi = {
  limits: {
    limitsLabel: 'Limits of the evidence',
    leadsLabel: 'Leads',
    checkLabel: 'Check before use',
  },
  annex: {
    // The format of the numbers and of the date of the strip.
    locale: 'en-GB',
    // The counts of the database, read from the final text.
    record: 'In the database',
    entities: 'Entities',
    critical: 'Entities under watch',
    official: 'Entities under watch on an official source',
    recordSource: 'Source: the text of this report, counts as at {date}',
    // The counts of the page data.
    report: 'In this report',
    // The research method is on the About page, under this anchor.
    method: 'Annex A. Research method',
    methodAnchor: 'annex-a',
  },
} as const;

/** The English copy of the report content. The copy of another locale has the same shape
 * (`ReportContent` in use-content.ts), and the page reads it from the content context. */
export const en = {
  report,
  parts,
  figureTexts,
  ui,
  openingUi,
  methodUi,
  payUi,
  portsFleetUi,
  financeUi,
  fightUi,
  ownershipUi,
  closingUi,
};
