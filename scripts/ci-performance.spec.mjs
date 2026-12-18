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
    ['success', 719],
    ['failure', 600],
    ['success', 720],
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
    median: 720,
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

test('partial retries only bill new executions and include genuine reruns', () => {
  const run = {
    created_at: '2026-12-18T02:00:00Z',
    updated_at: '2026-12-18T02:23:00Z',
  };
  const job = {
    name: '.NET full source browser qualification (1)',
    started_at: '2026-12-18T02:01:26Z',
    completed_at: '2026-12-18T02:09:03Z',
    run_attempt: 1,
    id: 1,
    conclusion: 'success',
    steps: [
      {
        name: 'Install dependencies',
        conclusion: 'success',
        started_at: '2026-12-18T02:01:30Z',
        completed_at: '2026-12-18T02:02:00Z',
      },
    ],
  };
  const copied = { ...job, id: 2, run_attempt: 2 };
  const rerun = {
    ...copied,
    id: 3,
    started_at: '2026-12-18T02:14:28Z',
    completed_at: '2026-12-18T02:22:57Z',
  };

  const result = measure(run, [copied, job, rerun]);

  assert.equal(result.runnerSeconds, 457 + 509);
  assert.equal(result.roundedMinutes, 17);
  assert.equal(result.installSeconds, 60);
  assert.equal(result.elapsed, 1380);
  assert.equal(measure(run, [job, { ...job, id: 4 }]).runnerSeconds, 914);
});

test('read-only metrics recover from a gateway timeout and bound repeated failures', async () => {
  const { readMetrics } = await import('./ci-performance.mjs');
  const statuses = [504, 502, 200];
  const read = async () =>
    new Response('{"id":42}', { status: statuses.shift() });
  const delays = [];

  const result = await readMetrics(read, async (delay) => delays.push(delay));

  assert.deepEqual(result, { id: 42 });
  assert.deepEqual(delays, [500, 1000]);
  for (const status of [403, 404, 503]) {
    let calls = 0;
    await assert.rejects(
      readMetrics(
        async () => {
          calls++;
          return new Response(null, { status });
        },
        async () => {},
      ),
      new RegExp('returned ' + status),
    );
    assert.equal(calls, status === 503 ? 3 : 1);
  }
});

test('production spans the first deploy start through the last verification, including retry delay', () => {
  const run = {
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:11:59Z',
  };
  const jobs = [
    ['Production / production / www', '07:00', '10:00'],
    ['Production / production / atc', '06:59', '08:05'],
    ['Production / production / www', '10:13', '11:58'],
    ['Verify complete browser inventories', '07:01', '11:59'],
  ].map(([name, start, end]) => ({
    name,
    started_at: '2026-01-01T00:' + start + 'Z',
    completed_at: '2026-01-01T00:' + end + 'Z',
  }));

  const measured = measure(run, jobs);

  assert.equal(measured.productionSeconds, 299);
  assert.equal(measured.elapsed, 719);
  assert.equal(measure(run, jobs.slice(-1)).productionSeconds, '—');
});
