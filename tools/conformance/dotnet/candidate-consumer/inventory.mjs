import assert from 'node:assert/strict';
import { readFileSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidateBrowserManifest } from '../harness/candidate-browser-manifest.ts';
import { validateCandidateCiReceipts } from './ci.mjs';

/** Compare exact identities, including multiplicity, against independent unsharded discovery. */
export function checkInventory(expected, actual) {
  assert.ok(
    expected.length && new Set(expected).size === expected.length,
    'Invalid test inventory',
  );
  assert.deepEqual(
    [...actual].sort(),
    [...expected].sort(),
    'Missing, duplicate or unexpected test',
  );
}

/** Playwright merges projects into specs. Include the project and nested title path in every identity. */
export function sourceIds(report, executed) {
  assert.deepEqual(report.errors, []);
  const ids = [];
  function visit(suite, parents) {
    const titles = [...parents, suite.title];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        assert.equal(test.expectedStatus, 'passed');
        if (executed) {
          assert.equal(test.status, 'expected');
          assert.equal(test.results.length, 1);
          assert.equal(test.results[0].retry, 0);
          assert.equal(test.results[0].status, 'passed');
        }
        ids.push(
          JSON.stringify([test.projectName, spec.file, ...titles, spec.title]),
        );
      }
    }
    for (const child of suite.suites ?? []) visit(child, titles);
  }
  for (const suite of report.suites) visit(suite, []);
  assert.ok(ids.length);
  return ids;
}

/** Recheck actual shard receipts after upload and report cold preparation and execution time. */
function verify(directory) {
  const read = (file) =>
    JSON.parse(readFileSync(resolve(directory, file), 'utf8'));
  const expected = sourceIds(read('expected.json'), false);
  assert.ok(expected.length >= 664, 'Source browser inventory shrank');
  const source = [];
  const candidate = [];
  const lines = [
    '### Cold recovery profile',
    '',
    '| Shard | npm | NuGet | Isolation | Browser | Slowest journey |',
    '|---|---:|---:|---:|---:|---|',
  ];
  for (const index of [1, 2, 3, 4, 5, 6]) {
    const report = read(
      'dotnet-source-browser-' +
        index +
        '/test-results/dotnet-source-browser/report.json',
    );
    assert.deepEqual(report.config.shard, { current: index, total: 6 });
    source.push(...sourceIds(report, true));
  }
  for (let index = 1; index <= 8; index++) {
    const shard = index + '/8';
    const root = 'dotnet-candidate-cold-recovery-' + index;
    const summary = read(root + '/ci-summary.json');
    const browser = read(root + '/receipts/browser/outcomes.json');
    assert.equal(summary.shard, shard);
    assert.equal(summary.status, 'passed');
    validateCandidateCiReceipts({
      shard,
      browser,
      isolation: read(root + '/receipts/isolation/isolation-evidence.json'),
    });
    candidate.push(...browser.outcomes.map((row) => row.id));
    const elapsed = summary.phases.map(
      (phase) => Math.round(phase.milliseconds / 1000) + 's',
    );
    const slowest = browser.outcomes.reduce((a, b) =>
      a.durationMs > b.durationMs ? a : b,
    );
    lines.push(
      '| ' +
        [
          shard,
          ...elapsed,
          slowest.id + ' (' + slowest.durationMs + ' ms)',
        ].join(' | ') +
        ' |',
    );
  }
  checkInventory(expected, source);
  checkInventory(
    candidateBrowserManifest('all').map((row) => row.id),
    candidate,
  );
  lines.push(
    '',
    source.length +
      ' source and ' +
      candidate.length +
      ' cold tests passed exactly once.',
    '',
  );
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  verify(process.argv[2]);
