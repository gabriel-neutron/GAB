import { expect, test } from 'vitest';

import { indexPending, TABLE_CAP, vectorText, WINDOW, windowsOf } from './passage-index.ts';
import type { Session } from './tool.ts';

test('windows overlap, cover the page and count code points', () => {
  const page = '𝔸'.repeat(WINDOW) + 'b'.repeat(100);
  const windows = windowsOf(page);
  expect(windows.map((one) => one.start)).toStrictEqual([0, 1800]);
  expect(Array.from(windows[0]?.text ?? '')).toHaveLength(WINDOW);
  expect(windows[1]?.text).toBe('𝔸'.repeat(200) + 'b'.repeat(100));
  expect(windowsOf('a'.repeat(WINDOW))).toHaveLength(1);
  expect(windowsOf('  \n ')).toStrictEqual([]);
});

const record = (table: boolean, pages: readonly string[]) => {
  const put: { page: number; start: number }[] = [];
  const session: Session = {
    query: (text, values) => {
      if (text.includes('put_document_vectors')) {
        put.push(...(JSON.parse(String(values[2])) as typeof put));
        return Promise.resolve({ rows: [] });
      }
      if (text.includes('page > $3')) {
        const next = Number(values[2]) + 1;
        const held = pages[next - 1];
        return Promise.resolve({ rows: held === undefined ? [] : [{ page: next, text: held }] });
      }
      return Promise.resolve({ rows: [{ id: 'doc_1', extractor: 'e', table }] });
    },
  };
  return { session, put };
};

const embed = (texts: readonly string[]) => Promise.resolve(texts.map(() => [1]));

test('the index holds the head of a large table and the whole of another document', async () => {
  const pages = ['a'.repeat(TABLE_CAP), 'b'.repeat(TABLE_CAP)];
  const table = record(true, pages);
  await indexPending(table.session, embed);
  expect(new Set(table.put.map((one) => one.page))).toStrictEqual(new Set([1]));
  const other = record(false, pages);
  await indexPending(other.session, embed);
  expect(new Set(other.put.map((one) => one.page))).toStrictEqual(new Set([1, 2]));
});

test('a model that fails writes nothing and names the document', async () => {
  const held = record(false, ['text']);
  const run = await indexPending(held.session, () => Promise.reject(new Error('down')));
  expect(held.put).toStrictEqual([]);
  expect(run).toStrictEqual({ indexed: 0, passages: 0, failed: [{ id: 'doc_1', reason: 'down' }] });
});

test('a vector is short text', () => {
  expect(vectorText([0.123456789, -1])).toBe('[0.12346,-1]');
});
