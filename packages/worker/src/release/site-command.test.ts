import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, test, vi } from 'vitest';

import { siteCommand } from './site-command.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const run = async (args: readonly string[]): Promise<{ code: number; text: string }> => {
  const lines: string[] = [];
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
    lines.push(String(line));
  });
  const code = await siteCommand(args);
  return { code, text: lines.join('\n') };
};

test.each([
  [[]],
  [['--release']],
  [['--out', 'gab-release-2026-12-18']],
  [['--release', 'some-folder']],
  [['--release', 'gab-release-2026-12-18', '--release', 'x']],
])('the words %j give the usage', async (args) => {
  const { code, text } = await run(args);
  expect(code).toBe(2);
  expect(text).toContain('Usage: pnpm worker site');
});

test('a site folder that exists already is refused with a message', async () => {
  const root = mkdtempSync(join(tmpdir(), 'site-command-'));
  mkdirSync(join(root, 'gab-release-2026-12-18'));
  mkdirSync(join(root, 'gab-site-2026-12-18'));
  const { code, text } = await run(['--release', join(root, 'gab-release-2026-12-18')]);
  expect(code).toBe(2);
  expect(text).toContain('gab-site-2026-12-18');
});
