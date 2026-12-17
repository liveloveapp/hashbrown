import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { workbenchFavicon } from '../src/tools/workbench-favicon';

test('workbench favicon wraps the site icon as a single PNG in an ICO directory', () => {
  const png = readFileSync(
    new URL('../public/image/logo/favicon.png', import.meta.url),
  );

  const icon = workbenchFavicon(png);

  expect(icon.readUInt16LE(2)).toBe(1);
  expect(icon.readUInt16LE(4)).toBe(1);
  expect(icon[6]).toBe(png.readUInt32BE(16));
  expect(icon[7]).toBe(png.readUInt32BE(20));
  expect(icon.readUInt32LE(14)).toBe(png.length);
  expect(icon.readUInt32LE(18)).toBe(22);
  expect(icon.subarray(22)).toEqual(png);
});
