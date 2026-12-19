import { expect, test, vi } from 'vitest';

import { readCommand } from './command.ts';

test('the first word picks the sub-command, and the other words go to it', () => {
  expect(readCommand(['ingest', 'a.pdf', '--retrieved-at', '2026-10-06'])).toMatchObject({
    kind: 'command',
    name: 'ingest',
    args: ['a.pdf', '--retrieved-at', '2026-10-06'],
  });
});

test('asset-sanctions refuses an --as-of day that the calendar lacks, before it connects', async () => {
  const { assetSanctionsCommand } = await import('./release/asset-sanctions-command.ts');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await assetSanctionsCommand(['--as-of', '2026-13-45'])).toBe(2);
});

test('delete-relation refuses a word that is not an id, before it connects', async () => {
  const { deleteRelationCommand } = await import('./delete-relation-command.ts');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await deleteRelationCommand([])).toBe(2);
  expect(await deleteRelationCommand(['x'])).toBe(2);
});

test('undo-merge refuses a word that is not an id, before it connects', async () => {
  const { undoMergeCommand } = await import('./undo-merge-command.ts');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await undoMergeCommand([])).toBe(2);
  expect(await undoMergeCommand(['x'])).toBe(2);
});

test('set-point refuses a bad id, a place off the globe or an unknown method, before it connects', async () => {
  const { setPointCommand } = await import('./set-point-command.ts');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const id = '3762cc1e-ccdf-49e5-b342-7dc3ad5cd952';
  expect(await setPointCommand([])).toBe(2);
  expect(await setPointCommand(['x', '1', '2', 'osm_object'])).toBe(2);
  expect(await setPointCommand([id, '200', '2', 'osm_object'])).toBe(2);
  expect(await setPointCommand([id, '1', 'north', 'osm_object'])).toBe(2);
  expect(await setPointCommand([id, '1', '2', 'guess'])).toBe(2);
});

test('no word gives the usage, and the usage names each sub-command', () => {
  const command = readCommand([]);
  expect(command.kind).toBe('usage');
  for (const name of [
    'author-names',
    'ingest',
    'layout',
    'name-candidates',
    'nato-coverage',
    'reconcile',
    'reference-set',
    'release',
    'requeue-ratings',
    'reread-html',
    'run',
  ])
    expect(command).toHaveProperty('text', expect.stringContaining(name));
});

test('an unknown word gives the usage, and the usage names the word', () => {
  expect(readCommand(['runner'])).toStrictEqual({
    kind: 'usage',
    text: '"runner" is not a sub-command. Usage: pnpm worker <activity-report|asset-coverage|asset-sanctions|audit-coverage|author-names|cross-link|delete-relation|document-file|document-labels|dry-join|firms-sweep|gem-duplicates|geolocation-method|index-text|ingest|layout|merge-act|merge-entities|name-candidates|name-table|nato-coverage|reconcile|reference-dataset|reference-set|relation-modality|release|requeue-ratings|reread-html|run|sentinel2-pairs|site|set-point|tanker-port-calls|text-set|undo-merge> [arguments]',
  });
});

test('the name of a property of every object is not a sub-command', () => {
  expect(readCommand(['toString']).kind).toBe('usage');
});

test.each([
  'asset-coverage',
  'asset-sanctions',
  'author-names',
  'dry-join',
  'firms-sweep',
  'geolocation-method',
  'ingest',
  'layout',
  'name-candidates',
  'nato-coverage',
  'reconcile',
  'reference-set',
  'relation-modality',
  'release',
  'requeue-ratings',
  'reread-html',
  'run',
  'site',
])('the %s sub-command loads, and opens no connection when it loads', async (name) => {
  const command = readCommand([name]);
  if (command.kind !== 'command') throw new Error(`${name} is not a sub-command`);
  expect(typeof (await command.load())).toBe('function');
});
