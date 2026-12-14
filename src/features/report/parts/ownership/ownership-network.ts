import raw from '../../data/ownership-network.json';
import { layoutNetwork } from './network-layout';

const KINDS = ['holding', 'narrower', 'relation'] as const;
/** The strength of the proof of a link: a holding that a document proves, a narrower wording, or
 * a role or a tie with no ownership. */
export type LinkKind = (typeof KINDS)[number];
const MARKS = {
  'natural person': 'person',
  'holding company': 'structure',
  trust: 'structure',
  fund: 'structure',
  company: 'company',
  bank: 'bank',
  'state body': 'state',
} as const;
export type PartyMark = (typeof MARKS)[keyof typeof MARKS];

// The width of the paper figure, in px.
const WIDTH = 640;

const parties: Readonly<Partial<Record<string, (typeof raw.parties)[keyof typeof raw.parties]>>> =
  raw.parties;
const partyOf = (id: string) => {
  const party = parties[id];
  const mark = Object.entries(MARKS).find(([type]) => type === party?.type)?.[1];
  if (party === undefined || mark === undefined)
    throw new Error(`ownership-network: "${id}" is no party with a known type`);
  return { id, ...party, mark };
};

/** The nine networks of the named account, each with its drawing. A party or a kind of link that
 * the file does not define stops the build. */
export const ownershipNetworks = raw.networks.map((network) => {
  const links = network.links.map((link) => {
    const kind = KINDS.find((one) => one === link.kind);
    if (kind === undefined) throw new Error(`ownership-network: "${link.kind}" is no kind`);
    return { ...link, kind };
  });
  const ids = [...new Set(links.flatMap((link) => [link.from, link.to]))];
  return { ...network, links, pieces: layoutNetwork(ids.map(partyOf), links, WIDTH) };
});
