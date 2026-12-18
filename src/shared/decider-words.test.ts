import { expect, it } from 'vitest';

import { deciderWords } from './decider-words';

it('names the rule and its version when a rule decided, and says accepted or rejected', () => {
  const origin = 'rule strong_sources v2 (fact digits: 1)';
  expect(deciderWords('rule', origin, 'accepted')).toBe(
    'accepted by the rule strong sources, version 2',
  );
  expect(deciderWords('rule', 'rule impossible v1 (fact digits: no fact)', 'rejected')).toBe(
    'rejected by the rule impossible, version 1',
  );
});

it('says that the company reported the fact itself when the rule self_report accepted it', () => {
  const origin = 'rule self_report v1 (report of 2025-12-31; fact digits: 3)';
  expect(deciderWords('rule', origin, 'accepted')).toBe(
    'accepted by the rule self report (reported by the company itself), version 1',
  );
});

it('says who confirmed the website that the company stated when the rule own_website accepted it', () => {
  const origin = 'rule own_website v1 (confirmed by Moscow Exchange; fact digits: 1)';
  expect(deciderWords('rule', origin, 'accepted')).toBe(
    'accepted by the rule own website (website stated by the company and confirmed by Moscow ' +
      'Exchange), version 1',
  );
  expect(deciderWords('rule', 'rule own_website v1', 'accepted')).toBe(
    'accepted by the rule own website (website stated by the company and confirmed by a second ' +
      'author), version 1',
  );
});

it('says that the company named a direct holder when the rule own_release accepted it', () => {
  const holder = 'rule own_release v1 (release of 2025-11-01; direct holder; fact digits: 3)';
  expect(deciderWords('rule', holder, 'accepted')).toBe(
    'accepted by the rule own release (direct holder named by the company, reported by the ' +
      'company itself), version 1',
  );
  const figure = 'rule own_release v1 (release of 2025-11-01; fact digits: 3)';
  expect(deciderWords('rule', figure, 'accepted')).toBe(
    'accepted by the rule own release (reported by the company itself), version 1',
  );
});

it('names the reference dataset when a row of a dataset that the operator approved was accepted', () => {
  expect(deciderWords('rule', 'reference dataset GEM, approved by the operator', 'accepted')).toBe(
    'accepted from the reference dataset GEM, approved by the operator, not checked by GAB',
  );
});

it('says validated manually for the operator, also for an older decision with no origin', () => {
  const manual = 'validated manually by the operator';
  expect(deciderWords('unit', manual, 'accepted')).toBe(manual);
  expect(deciderWords(null, null, 'accepted')).toBe(manual);
  expect(deciderWords('group', manual, 'accepted')).toBe(`${manual}, group action`);
});

it('names an AI reviewer by its own words, and says that a human did not decide', () => {
  for (const mode of ['unit', 'relation'] as const)
    for (const verdict of ['accepted', 'rejected'] as const)
      expect(deciderWords(mode, 'decided by an AI reviewer', verdict)).toBe(
        'decided by an AI reviewer and not by a human',
      );
  expect(deciderWords('group', 'decided by an AI reviewer', 'accepted')).toBe(
    'decided by an AI reviewer and not by a human, group action',
  );
});

it('never calls a decision of a rule a decision of the operator', () => {
  expect(deciderWords('rule', 'rule strong_sources v1', 'accepted')).not.toMatch(/operator/u);
  expect(deciderWords('rule', null, 'accepted')).not.toMatch(/operator/u);
});
