import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './ci-performance.mjs';

test('duration includes queueing and runner time counts overlapping jobs independently', () => {
  const run = {
    created_at: '2026-01-01T01:00:00Z',
    updated_at: '2026-01-01T01:02:00Z',
  };
  const job = {
    started_at: '2026-01-01T01:00:10Z',
    completed_at: '2026-01-01T01:01:11Z',
    steps: [
      { name: 'Setup Node.js', conclusion: 'success' },
      { name: 'Cache Next.js compiler data', conclusion: 'success' },
      { name: 'npm cache hit', conclusion: 'success' },
      { name: 'Next cache hit', conclusion: 'skipped' },
    ],
  };

  const result = measure(run, [job, job, { ...job, conclusion: 'skipped' }]);

  assert.equal(result.elapsed, 120);
  assert.equal(result.runnerSeconds, 122);
  assert.equal(result.roundedMinutes, 4);
  assert.equal(result.cache.npm, '2/2');
  assert.equal(result.cache.Next, '0/2');
  assert.equal(result.cache.Playwright, '—');
});

test('the rolling full-run summary counts queueing, deployment and failure separately', async () => {
  const { fullRunSummary } = await import('./ci-performance.mjs');
  const rows = [
    ['success', 899],
    ['failure', 600],
    ['success', 900],
    ['success', 1001],
  ].map(([result, elapsed]) => ({ result, elapsed, full: true }));

  const summary = fullRunSummary([
    ...rows,
    { result: 'success', elapsed: 120, full: false },
  ]);

  assert.deepEqual(summary, {
    runs: 4,
    green: 3,
    under: 1,
    median: 900,
    p90: 1001,
  });
});

test('only the latest twenty full runs contribute and failed samples have no latency percentile', async () => {
  const { fullRunSummary } = await import('./ci-performance.mjs');
  const failed = { result: 'failure', elapsed: 1200, full: true };

  const summary = fullRunSummary([
    ...Array(20).fill(failed),
    { ...failed, result: 'success' },
  ]);

  assert.deepEqual(summary, {
    runs: 20,
    green: 0,
    under: 0,
    median: null,
    p90: null,
  });
});

test('full runs include website, package and both browser lanes and report cold runner variation', () => {
  const run = {
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:02:00Z',
  };
  const jobs = [
    'Validate affected projects (website)',
    '.NET package acceptance',
    '.NET full source browser qualification (1)',
    '.NET candidate cold recovery (1)',
    '.NET candidate cold recovery (2)',
  ].map((name, index) => ({
    name,
    started_at: run.created_at,
    completed_at: index === 4 ? run.updated_at : '2026-01-01T00:01:00Z',
    conclusion: 'success',
  }));

  const actual = measure(run, jobs);

  assert.equal(actual.full, true);
  assert.equal(actual.coldRange, '60–120');
  assert.equal(measure(run, jobs.slice(1)).full, false);
});

test('report separates the worst wait for a runner after planning from later dependent jobs', () => {
  const start = '2026-01-01T01:00:00Z';
  const end = '2026-01-01T01:20:00Z';
  const jobs = [
    'Select affected checks',
    'Validate affected projects (website)',
    '.NET candidate cold recovery (1)',
    'Production / production / www',
  ].map((name, i) => ({
    name,
    started_at: [
      start,
      '2026-01-01T01:07:00Z',
      '2026-01-01T01:01:10Z',
      '2026-01-01T01:16:00Z',
    ][i],
    completed_at: i ? end : '2026-01-01T01:01:00Z',
  }));

  const measured = measure({ created_at: start, updated_at: end }, jobs);

  assert.equal(measured.startDelay, 360);
  assert.equal(measured.elapsed, 1200);
});
