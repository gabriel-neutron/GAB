import { expect, test } from 'vitest';

import { ACCEPTED_STRIKE, FIRE, SITE, STRIKE, UNSEEN_STRIKE } from './event-fixture.ts';
import { readEventImages } from './event-images.ts';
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
