import { expect, test } from 'vitest';

import { ACCEPTED_STRIKE, FIRE, SITE, STRIKE, UNSEEN_STRIKE } from './event-fixture.ts';
import { heldStrikes, pairCounts, pairStatus, readEventImages } from './event-images.ts';
import { eventsAt } from './event-lane.ts';
import { FIXTURE_RELEASE } from './fixture-release.ts';
import { SiteReleaseFault } from './site-release-fault.ts';

const imagesOf = (id: string) =>
  eventsAt(FIXTURE_RELEASE.events, SITE).find((one) => one.id === id)?.images;

test('a strike gives its two sides: an image with its credit, or the scenes that were tried', () => {
  expect(imagesOf(STRIKE)?.before).toEqual({
    path: 'images/doc_s2_before.jpg',
    day: '2026-05-10',
    scene: 'S2B_MSIL2A_20260510',
    cloud: 0.031,
    attribution: 'Contains modified Copernicus Sentinel data 2026',
  });
  expect(imagesOf(STRIKE)?.after).toMatchObject({ path: 'images/doc_s2_after.jpg' });
  expect(imagesOf(ACCEPTED_STRIKE)?.after).toHaveProperty(
    'tried',
    'no clear image after (window 2026-03-03 to 2026-03-17): tried a scene (90 percent cloud)',
  );
  expect(Object.keys(imagesOf(UNSEEN_STRIKE) ?? {}).sort()).toEqual(['after', 'before']);
});

test('an event with no row, and a release written before the images, give no images', () => {
  expect(imagesOf(FIRE)).toBeUndefined();
  for (const event of eventsAt(FIXTURE_RELEASE.off, SITE)) expect(event.images).toBeUndefined();
  expect(FIXTURE_RELEASE.on.imagesOfEvent.size).toBe(0);
});

const HEADER = 'event_id,side,image_path,scene_day,scene_id,cloud,attribution,tried\r\n';

test.each([
  ['a side that is not a side', 'e,middle,,,,,,tried'],
  ['an image path outside the image folder', 'e,before,../x.jpg,2026-05-10,s,0.1,c,'],
  ['a cloud share above one', 'e,before,images/d.jpg,2026-05-10,s,1.5,c,'],
  ['a row with no image and no tried text', 'e,before,,,,,,'],
])('the read refuses %s', (_, row) => {
  expect(() => readEventImages(`${HEADER}${row}\r\n`)).toThrow(SiteReleaseFault);
});

const pair = (id: string, days: string[], before?: [string, string], after?: [string, string]) => ({
  id,
  days,
  ...(before === undefined ? {} : { before: { image: before[0], day: before[1] } }),
  ...(after === undefined ? {} : { after: { image: after[0], day: after[1] } }),
});

test('the rule of a pair holds each strike that fails it, with the first reason in the order of the check', () => {
  const held = heldStrikes([
    pair('good', ['2026-05-14', '2026-05-15'], ['a', '2026-05-07'], ['b', '2026-05-22']),
    pair('month', ['2026-05'], ['c', '2026-04-30'], ['d', '2026-06-02']),
    pair('none', ['2026-05-15']),
    pair('early', ['2026-05-15'], ['e', '2026-05-13']),
    pair('late', ['2026-05-15'], undefined, ['f', '2026-05-17']),
    pair('same day', ['2026-05-15'], ['g', '2026-05-15'], ['h', '2026-05-17']),
    pair('far', ['2026-05-15'], ['i', '2026-05-07'], ['j', '2026-05-17']),
    pair('one', ['2026-06-01'], ['k', '2026-05-30'], ['shared', '2026-06-03']),
    pair('two', ['2026-06-05'], ['shared', '2026-06-03'], ['l', '2026-06-07']),
  ]);
  expect(Object.fromEntries(held)).toEqual({
    month: 'the claimed day is not a full day',
    none: 'no clear image before or after',
    early: 'no clear image after',
    late: 'no clear image before',
    'same day': 'an image is not strictly before or after the claimed day',
    far: 'an image is more than 7 days from the claimed day',
    one: 'an image is also a side of another strike',
    two: 'an image is also a side of another strike',
  });
});

test('the status of a release row and the counts of a release', () => {
  const image = { path: 'images/a.jpg', day: '2026-05-10', scene: 's', cloud: 0, attribution: 'c' };
  expect(pairStatus({ before: image, after: image })).toBeNull();
  expect(pairStatus({ before: image, after: { tried: 'no clear image after (window x)' } })).toBe(
    'No valid pair: no clear image after',
  );
  const held = { tried: 'No valid pair: an image is also a side of another strike' };
  expect(pairStatus({ before: held, after: held })).toBe(held.tried);
  const counts = pairCounts([{ before: image, after: image }, { before: held, after: held }, {}]);
  expect(counts.pairs).toBe(1);
  expect(Object.fromEntries(counts.held)).toEqual({
    [held.tried]: 1,
    'No valid pair: no clear image before or after': 1,
  });
});
