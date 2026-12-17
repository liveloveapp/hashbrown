import { expect, test } from 'vitest';
import {
  verifyProviderRun,
  workbenchReleaseMatrix,
} from '../src/tools/workbench-release-matrix';
import { workbenchLessons } from '../examples/quickstart/runtime/workbench-lessons';

test('release coverage includes both widths for each public placement without sending prompts by default', () => {
  const matrix = workbenchReleaseMatrix();

  for (const sdk of ['react', 'angular']) {
    const cases = matrix.filter((row) => row.sdk === sdk);

    expect(cases.filter((row) => row.surface === 'standalone')).toHaveLength(
      workbenchLessons.length * 2,
    );
    expect(
      cases.filter((row) => row.surface === 'docs').length,
    ).toBeGreaterThanOrEqual(106);
    expect(
      cases.filter((row) => row.surface === 'blog').length,
    ).toBeGreaterThanOrEqual(14);
    expect(cases.filter((row) => row.launcher).length).toBeGreaterThanOrEqual(
      28,
    );
    expect(cases.every((row) => !row.live)).toBe(true);
  }
});

test('opt-in Live covers each provider lesson once per surface and SDK, skipping scripted, browser and server setups', () => {
  const matrix = workbenchReleaseMatrix({ live: true });

  const live = matrix.filter((row) => row.live);
  const keys = live.map((row) => [row.sdk, row.id, row.surface].join('/'));

  expect(new Set(keys).size).toBe(keys.length);
  for (const sdk of ['react', 'angular']) {
    for (const surface of ['docs', 'standalone']) {
      expect(
        live.filter((row) => row.sdk === sdk && row.surface === surface),
      ).toHaveLength(24);
    }
    expect(keys).toContain(sdk + '/prose/blog');
    expect(keys).not.toContain(sdk + '/tool-grouping/blog');
    expect(keys).not.toContain(sdk + '/server-threads/standalone');
  }
});

test('lesson filters fail closed on typos and keep all placements of the selected lessons', () => {
  const options = { lessons: 'tools,prose' };

  const matrix = workbenchReleaseMatrix(options);

  expect(new Set(matrix.map((row) => row.id))).toEqual(
    new Set(['tools', 'prose']),
  );
  expect(() => workbenchReleaseMatrix({ lessons: 'pros' })).toThrow(/pros/);
});

test('a successful request cannot mask a failed continuation, fallback or missing provider response', () => {
  const ok = { status: 200, source: 'provider' };

  expect(() => verifyProviderRun([ok, ok])).not.toThrow();
  expect(() => verifyProviderRun([])).toThrow();
  expect(() => verifyProviderRun([ok, { status: 429 }])).toThrow(/429/);
  expect(() =>
    verifyProviderRun([{ status: 200, source: 'test-fixture' }]),
  ).toThrow();
});

test('Debugging requires one deliberate denial followed by a real provider retry', () => {
  const denial = { status: 403, source: 'demo-failure' };
  const reply = { status: 200, source: 'provider' };

  expect(() => verifyProviderRun([denial, reply], 'debugging')).not.toThrow();
  expect(() => verifyProviderRun([denial], 'debugging')).toThrow();
  expect(() => verifyProviderRun([reply], 'debugging')).toThrow();
  expect(() =>
    verifyProviderRun([denial, denial, reply], 'debugging'),
  ).toThrow();
  expect(() => verifyProviderRun([denial, reply], 'tools')).toThrow();
});
