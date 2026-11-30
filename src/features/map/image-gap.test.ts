import { expect, test } from 'vitest';

import { gapWords } from './image-gap';

test('a claim of one day gives the exact gap on each side', () => {
  expect(gapWords('before', '2026-03-01', ['2026-03-02'])).toBe('1 day before the claimed day');
  expect(gapWords('after', '2026-03-12', ['2026-03-02'])).toBe('10 days after the claimed day');
});

test('a night gives the gap at least and at most, from the two stored days', () => {
  expect(gapWords('before', '2026-05-10', ['2026-05-14', '2026-05-15'])).toBe(
    'at least 4 days and at most 5 days before the claimed days',
  );
  expect(gapWords('after', '2026-05-18', ['2026-05-14', '2026-05-15'])).toBe(
    'at least 3 days and at most 4 days after the claimed days',
  );
});

test('a month or no stored day gives no gap', () => {
  expect(gapWords('before', '2026-05-10', ['2026-05'])).toBeNull();
  expect(gapWords('after', '2026-05-10', [])).toBeNull();
});

test('an image on the wrong side of the claimed day gives no gap', () => {
  expect(gapWords('before', '2026-05-14', ['2026-05-12'])).toBeNull();
  expect(gapWords('after', '2026-05-10', ['2026-05-12'])).toBeNull();
});
