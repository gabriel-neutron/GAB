import type { DecisionMode } from './read/model';

// The origin of a rule decision is "rule <name> v<version>", and the inputs of the rule may follow.
const RULE_NAMES: readonly string[] = [
  'impossible',
  'doubt',
  'strong_sources',
  'self_report',
  'own_release',
  'own_website',
  'weak_sources',
];

const ruleOf = (origin: string | null): string | null => {
  const [kind, name, tag] = (origin ?? '').split(' ');
  const version = tag?.startsWith('v') ? Number(tag.slice(1)) : Number.NaN;
  if (kind !== 'rule' || name === undefined || !RULE_NAMES.includes(name)) return null;
  if (!Number.isInteger(version)) return null;
  // The rules self_report and own_release say that the company reported the fact itself, and the
  // rule own_website says who confirmed the website that the company stated.
  const confirmer = /\(confirmed by ([^;]+);/u.exec(origin ?? '')?.[1] ?? 'a second author';
  const holder = (origin ?? '').includes('; direct holder;')
    ? 'direct holder named by the company, '
    : '';
  const said =
    name === 'self_report'
      ? ' (reported by the company itself)'
      : name === 'own_release'
        ? ` (${holder}reported by the company itself)`
        : name === 'own_website'
          ? ` (website stated by the company and confirmed by ${confirmer})`
          : '';
  return `the rule ${name.replaceAll('_', ' ')}${said}, version ${version}`;
};

/** The origin that the record keeps for a decision of an AI reviewer. */
const AI_REVIEWER = 'decided by an AI reviewer';

/** Who or what decided an act, in words, from the mode and the origin that the record keeps. A
 * rule is named with its version. An AI reviewer is named, and the words say that no human
 * decided. Only the operator validates manually, so an older decision with no origin reads as
 * manual too. */
export const deciderWords = (
  mode: DecisionMode | null,
  origin: string | null,
  verdict: 'accepted' | 'rejected',
): string => {
  const rule = ruleOf(origin);
  if (rule !== null) return `${verdict} by ${rule}`;
  // The origin of a row of a reference dataset names the dataset, and says that GAB did not check it.
  if (mode === 'rule' && origin?.startsWith('reference dataset ') === true)
    return `${verdict} from the ${origin}, not checked by GAB`;
  if (mode === 'rule') return `${verdict} by a rule`;
  if (origin === AI_REVIEWER)
    return mode === 'group'
      ? `${AI_REVIEWER} and not by a human, group action`
      : `${AI_REVIEWER} and not by a human`;
  return mode === 'group'
    ? 'validated manually by the operator, group action'
    : 'validated manually by the operator';
};
