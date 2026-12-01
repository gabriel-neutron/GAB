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
import { pairCounts } from '@gab/release/event-images';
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
const COUNTS = pairCounts(EVENTS.imagesOfEvent.values());

const htmlOf = (id: string): string => {
  const event = eventsAt(EVENTS, SITE).find((one) => one.id === id);
  if (event === undefined) throw new Error(`The fixture has no event ${id}.`);
  return renderToStaticMarkup(<StrikeImages event={event} counts={COUNTS} />);
};

const NOTICE =
  'These images show the site on two days. They do not show if a strike caused a change.';

test('a pair shows one view with a line to move, two dates, the gap, and the sources behind a control', () => {
  const html = htmlOf(STRIKE);
  expect(html.match(/<img /gu)).toHaveLength(2);
  expect(html).toContain('type="range"');
  expect(html).toContain('>2026-05-10</span>');
  expect(html).toContain('>2026-05-18</span>');
  expect(html).toContain(', 8 days apart.');
  expect(html).toContain('Contains modified Copernicus Sentinel data 2026');
  expect(html).toContain('<summary');
  expect(html).toContain('at least 4 days and at most 5 days before the claimed days');
  expect(html).toContain('S2B_MSIL2A_20260510');
  expect(html).toContain('Cloud over the box: 3.1 percent. 10 m for each pixel.');
  expect(html).toContain(NOTICE);
  expect(html).toContain('10 m images usually cannot show the damage of a drone strike.');
  expect(html).toContain('GAB did not confirm the strike.');
  expect(html).toContain('each image is at most 7 days from the claimed day');
  expect(html).toContain('The selection never uses the visible change.');
  expect(html).not.toContain('No valid pair: no clear image before</p>');
});

test('one side only shows no image and the status "No valid pair" with its reason', () => {
  const html = htmlOf(ACCEPTED_STRIKE);
  expect(html).not.toContain('<img ');
  expect(html).not.toContain('type="range"');
  expect(html).toContain('role="status"');
  expect(html).toContain('>No valid pair: no clear image after</p>');
});

test('the details count the strikes with a pair and the strikes held for each reason', () => {
  const html = htmlOf(STRIKE);
  expect(html).toMatch(/<span[^>]*>1<\/span> strikes show a pair/u);
  expect(html).toMatch(/No valid pair: no clear image after: <span[^>]*>1<\/span>/u);
});

test('an event with no image row gives nothing', () => {
  expect(htmlOf(FIRE)).toBe('');
});

test('the view never says that an image shows a strike or its result', () => {
  for (const id of [STRIKE, ACCEPTED_STRIKE, UNSEEN_STRIKE])
    expect(htmlOf(id)).not.toMatch(
      /damage-confirmed|\bhit\b|destroyed|confirmed|verified|shows the strike/iu,
    );
});
