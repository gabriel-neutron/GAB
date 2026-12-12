import { expect, test } from 'vitest';

import { clipContext } from './review-read.ts';

test('a passage keeps the words nearest to it, and its own text whole', () => {
  const text = 'x'.repeat(5000);
  const far = {
    document: 'doc_1',
    text,
    before: `far${'b'.repeat(2000)}`,
    after: `${'a'.repeat(2000)}far`,
  };
  expect(clipContext({ unit: 'u', passages: [far] })).toEqual({
    unit: 'u',
    passages: [{ document: 'doc_1', text, before: 'b'.repeat(2000), after: 'a'.repeat(2000) }],
  });
});

test('a passage with no words around it and a unit with no passage stay as they are', () => {
  const unit = { passages: [{ text: 'x', before: null, after: null }] };
  expect(clipContext(unit)).toEqual(unit);
  expect(clipContext({ unit: 'u' })).toEqual({ unit: 'u' });
});
