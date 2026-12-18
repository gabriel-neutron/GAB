import { expect, test, vi } from 'vitest';

import { gentleEmbed } from './gentle-embed.ts';

test('small batches, a rest after each one, and a wait while the PC is hot or full', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const heat = [90, 50, 50, 50];
  const free = [1e9, 1, 1e9, 1e9];
  const slept: number[] = [];
  const sizes: number[] = [];
  let clock = 0;
  const embed = gentleEmbed(
    (texts) => {
      sizes.push(texts.length);
      clock += 100;
      return Promise.resolve(texts.map((text) => [Number(text)]));
    },
    {
      celsius: () => Promise.resolve(heat.shift() ?? 50),
      freeBytes: () => free.shift() ?? 1e9,
      now: () => clock,
      sleep: (ms) => Promise.resolve(slept.push(ms)),
    },
  );
  const texts = Array.from({ length: 10 }, (_, at) => String(at));
  expect(await embed(texts)).toStrictEqual(texts.map((text) => [Number(text)]));
  expect(sizes).toStrictEqual([8, 2]);
  expect(slept).toStrictEqual([30_000, 30_000, 100, 100]);
});

test('a PC that stays hot ends the run', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const embed = gentleEmbed(() => Promise.reject(new Error('no load')), {
    celsius: () => Promise.resolve(Infinity),
    freeBytes: () => 1e9,
    now: () => 0,
    sleep: () => Promise.resolve(),
  });
  await expect(embed(['a'])).rejects.toThrow(/too hot/u);
});
