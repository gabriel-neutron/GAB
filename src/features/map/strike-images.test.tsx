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

test('a pair shows one view with a line to move, two dates, and the sources behind a control', () => {
  const html = htmlOf(STRIKE);
  expect(html.match(/<img /gu)).toHaveLength(2);
  expect(html).toContain('type="range"');
  expect(html).toContain('>2026-05-10</span>');
  expect(html).toContain('>2026-05-18</span>');
  expect(html).toContain('Contains modified Copernicus Sentinel data 2026');
  expect(html).toContain('<summary');
  expect(html).toContain('at least 4 days and at most 5 days before the claimed days');
  expect(html).toContain('S2B_MSIL2A_20260510');
  expect(html).toContain('Cloud over the box: 3.1 percent. 10 m for each pixel.');
  expect(html).toContain(NOTICE);
  expect(html).toContain('This registry states no damage.');
  expect(html).toContain('within 15 days of the claimed day, with cloud under 20 percent');
  expect(html).not.toContain('No clear scene');
});

test('one side shows its image alone, with no line, and says the other side has no clear scene', () => {
  const html = htmlOf(ACCEPTED_STRIKE);
  expect(html.match(/<img /gu)).toHaveLength(1);
  expect(html).not.toContain('type="range"');
  expect(html).toContain('5 days before the claimed day');
  expect(html).toContain('No clear scene within 15 days on the other side.');
});

test('a strike with no image and an event with no images give nothing', () => {
  expect(htmlOf(UNSEEN_STRIKE)).toBe('');
  expect(htmlOf(FIRE)).toBe('');
});

test('the view never says that an image shows a strike or its result', () => {
  for (const id of [STRIKE, ACCEPTED_STRIKE, UNSEEN_STRIKE])
    expect(htmlOf(id)).not.toMatch(
      /damage-confirmed|\bhit\b|destroyed|confirmed|verified|shows the strike/iu,
    );
});
