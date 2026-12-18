import { expect, test } from 'vitest';

import { shareDateOf, shareWords } from './share.ts';

test('a share reads in percent, and a share that GEM estimated says so', () => {
  expect(shareWords({ share_pct: { v: 40.4 } })).toBe('share 40.4%');
  expect(shareWords({ share_pct: { v: 40.4 }, share_imputed: { v: false } })).toBe('share 40.4%');
  expect(shareWords({ share_pct: { v: 51 }, share_imputed: { v: true } })).toBe(
    'share 51%, estimated by GEM',
  );
  expect(shareWords({ share_imputed: { v: true } })).toBe('share estimated by GEM');
  expect(shareWords({})).toBeNull();
  expect(shareWords({ share_pct: { v: '38.37' } })).toBe('share 38.37%');
  expect(shareWords({ share_pct: { v: '95.679' } })).toBe('share 95.679%');
  expect(shareWords({ share_pct: { v: 'half' } })).toBeNull();
});

test('a date of a document is a year, a year and a month, or a day', async () => {
  const { isDocumentDate } = await import('./share.ts');
  expect(['2024', '2024-12', '2024-12-31'].every(isDocumentDate)).toBe(true);
  expect(['24', '2024-13', '2024-12-32', 'end of 2024', 2024].some(isDocumentDate)).toBe(false);
});

test('the date of the document of a share takes the newer key first, then the older key', () => {
  expect(shareDateOf('2025', '2024-12-31')).toBe('2025');
  expect(shareDateOf(undefined, '2024-12-31')).toBe('2024-12-31');
  expect(shareDateOf('soon', 'later')).toBeNull();
});
