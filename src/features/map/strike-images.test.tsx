import { renderToStaticMarkup } from 'react-dom/server';
import { eventsAt } from '@gab/release/event-lane';
import {
  ACCEPTED_STRIKE,
  FIRE,
  SITE,
  STRIKE,
  UNSEEN_STRIKE,
  withEvents,
} from '@gab/release/event-fixture';
import { readSiteRelease } from '@gab/release/site-release';
import { expect, test } from 'vitest';

import { StrikeImages } from './strike-images';

const FILES = import.meta.glob<string>('../../../packages/site/fixtures/release/*', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const EVENTS = readSiteRelease(
  withEvents(
    new Map(Object.entries(FILES).map(([path, text]) => [path.split('/').pop() ?? path, text])),
  ),
);

const htmlOf = (id: string): string => {
  const event = eventsAt(EVENTS, SITE).find((one) => one.id === id);
  if (event === undefined) throw new Error(`The fixture has no event ${id}.`);
  return renderToStaticMarkup(<StrikeImages event={event} />);
};

const NOTICE =
  'These images show the site on two days. They do not show if a strike caused a change.';

test('a pair shows two images side by side, each with its caption and its credit', () => {
  const html = htmlOf(STRIKE);
  expect(html.match(/<img /gu)).toHaveLength(2);
  expect(html).toContain('Before the claimed day');
  expect(html).toContain('After the claimed day');
  expect(html).toContain('alt="Sentinel-2 image of the site on 2026-05-10"');
  expect(html).toContain('at least 4 days and at most 5 days before the claimed days');
  expect(html).toContain('S2B_MSIL2A_20260510');
  expect(html).toContain('Cloud over the box: 3.1 percent. 10 m for each pixel.');
  expect(html).toContain('Contains modified Copernicus Sentinel data 2026.');
  expect(html).toContain(NOTICE);
  expect(html).toContain('This registry states no damage.');
  expect(html).toContain('within 15 days of the claimed day, with cloud under 20 percent');
  expect(html).not.toContain('No clear scene');
});

test('one side shows its image alone and says that the other side has no clear scene', () => {
  const html = htmlOf(ACCEPTED_STRIKE);
  expect(html.match(/<img /gu)).toHaveLength(1);
  expect(html).toContain('5 days before the claimed day');
  expect(html).toContain('No clear scene within 15 days on the other side.');
  expect(html).toContain(NOTICE);
});

test('no image gives one sentence, and an event with no images gives nothing', () => {
  expect(htmlOf(UNSEEN_STRIKE)).toBe(
    '<p class="max-w-prose text-muted-foreground">No clear Sentinel-2 scene within 15 days before or after the claimed day, with cloud under 20 percent.</p>',
  );
  expect(htmlOf(FIRE)).toBe('');
});

test('the panel never says that an image shows a strike or its result', () => {
  for (const id of [STRIKE, ACCEPTED_STRIKE, UNSEEN_STRIKE])
    expect(htmlOf(id)).not.toMatch(
      /damage-confirmed|\bhit\b|destroyed|confirmed|verified|shows the strike/iu,
    );
});
