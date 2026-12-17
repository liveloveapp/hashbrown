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
