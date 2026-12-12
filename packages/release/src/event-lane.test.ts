import { expect, test } from 'vitest';

import { SITE, STRIKE } from './event-fixture.ts';
import { eventsAt } from './event-lane.ts';
import { FIXTURE_RELEASE } from './fixture-release.ts';

test('an event with two occurred_at claims to its site is given once', () => {
  const release = FIXTURE_RELEASE.events;
  const claims = release.claimsAbout.get(SITE) ?? [];
  const twice = claims.find(
    (one) =>
      one.kind === 'relation' &&
      one.relation.fromId === STRIKE &&
      one.relation.type === 'occurred_at',
  );
  if (twice === undefined) throw new Error('The fixture has no occurred_at claim of the strike.');
  const doubled = {
    ...release,
    claimsAbout: new Map(release.claimsAbout).set(SITE, [...claims, twice]),
  };
  const ids = eventsAt(doubled, SITE).map((one) => one.id);
  expect(ids.filter((id) => id === STRIKE)).toHaveLength(1);
  expect(ids).toEqual(eventsAt(release, SITE).map((one) => one.id));
});
