import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const seconds = (start, end) => (Date.parse(end) - Date.parse(start)) / 1000;

const budgetMinutes = 12;
const budget = budgetMinutes * 60;
const windowSize = 20;

/** Summarize the latest full runs in newest-first order, measuring latency on successful runs. */
export function fullRunSummary(rows) {
  const full = rows.filter((row) => row.full).slice(0, windowSize);
  const green = full
    .filter((row) => row.result === 'success')
    .map((row) => row.elapsed)
    .sort((a, b) => a - b);
  const mid = Math.floor(green.length / 2);
  return {
    runs: full.length,
    green: green.length,
    under: green.filter((value) => value < budget).length,
    median: !green.length
      ? null
      : green.length % 2
        ? green[mid]
        : (green[mid - 1] + green[mid]) / 2,
    p90: green[Math.ceil(green.length * 0.9) - 1] ?? null,
  };
}

/** Measure elapsed time separately from aggregate runner use. Skipped jobs consume no runner. */
export function measure(run, jobs) {
  // GitHub assigns a new job ID to a carried-over result on a partial
  // rerun. Keep its first attempt. Distinct execution windows still count.
  const firstAttempt = new Map();
  const executed = jobs
    .toSorted((a, b) => a.run_attempt - b.run_attempt)
    .filter((job) => {
      if (job.conclusion === 'skipped' || !job.started_at || !job.completed_at)
        return false;
      if (!job.name || !job.run_attempt) return true;
      const key = JSON.stringify([job.name, job.started_at, job.completed_at]);
      if (!firstAttempt.has(key)) firstAttempt.set(key, job.run_attempt);
      return firstAttempt.get(key) === job.run_attempt;
    });
  const durations = executed.map((job) =>
    seconds(job.started_at, job.completed_at),
  );
  const steps = executed.flatMap((job) => job.steps ?? []);
  const cache = {};
  for (const [key, setup] of Object.entries({
    npm: 'Setup Node.js',
    Playwright: 'Cache Playwright browsers',
    Next: 'Cache Next.js compiler data',
  })) {
    const samples = executed.filter(
      (job) =>
        job.steps?.some((step) => step.name === key + ' cache hit') &&
        job.steps.some(
          (step) => step.name === setup && step.conclusion === 'success',
        ),
    );
    const hits = samples.filter((job) =>
      job.steps.some(
        (step) =>
          step.name === key + ' cache hit' && step.conclusion === 'success',
      ),
    );
    cache[key] = samples.length ? hits.length + '/' + samples.length : '—';
  }
  // Include scheduling delay in elapsed time and expose it separately from
  // execution. Match each job to its own attempt when a run was retried.
  const plans = new Map(
    executed
      .filter((job) => job.name === 'Select affected checks')
      .map((job) => [job.run_attempt, job.completed_at]),
  );
  const delays = executed
    .filter(
      (job) =>
        plans.has(job.run_attempt) &&
        [
          'Validate affected projects (',
          '.NET package acceptance',
          '.NET candidate cold recovery',
          '.NET full source browser qualification',
        ].some((prefix) => job.name?.startsWith(prefix)),
    )
    .map((job) => seconds(plans.get(job.run_attempt), job.started_at));
  const production = executed.filter((job) =>
    job.name?.startsWith('Production / production / '),
  );
  const productionSeconds = production.length
    ? (Math.max(...production.map((job) => Date.parse(job.completed_at))) -
        Math.min(...production.map((job) => Date.parse(job.started_at)))) /
      1000
    : '—';
  const cold = executed
    .filter((job) => job.name?.startsWith('.NET candidate cold recovery'))
    .map((job) => seconds(job.started_at, job.completed_at));
  return {
    full:
      cold.length > 0 &&
      [
        'Validate affected projects (website)',
        '.NET package acceptance',
        '.NET full source browser qualification',
      ].every((name) => executed.some((job) => job.name?.startsWith(name))),
    productionSeconds,
    startDelay: delays.length ? Math.max(0, ...delays) : '—',
    coldRange: cold.length ? Math.min(...cold) + '–' + Math.max(...cold) : '—',
    elapsed: seconds(run.created_at, run.updated_at),
    runnerSeconds: durations.reduce((a, b) => a + b, 0),
    roundedMinutes: durations.reduce((a, b) => a + Math.ceil(b / 60), 0),
    installSeconds: steps
      .filter(
        (s) => s.name === 'Install dependencies' && s.conclusion === 'success',
      )
      .reduce((sum, s) => sum + seconds(s.started_at, s.completed_at), 0),
    cache,
  };
}

/** Retry transient gateway errors only for read-only Actions metadata. */
export async function readMetrics(request, wait = sleep) {
  for (let attempt = 0; ; attempt++) {
    const response = await request();
    if (response.ok) return response.json();
    await response.body?.cancel();
    if (attempt === 2 || ![502, 503, 504].includes(response.status))
      throw new Error('Actions metrics API returned ' + response.status);
    await wait(500 * 2 ** attempt);
  }
}

/** Fetch read-only job metadata. Never download or execute code or artifacts from the measured runs. */
async function report() {
  const { GITHUB_REPOSITORY, GH_TOKEN, RUN_ID, GITHUB_STEP_SUMMARY } =
    process.env;
  assert.match(RUN_ID, /^\d+$/);
  const base = 'https://api.github.com/repos/' + GITHUB_REPOSITORY + '/actions';
  const get = (path) =>
    readMetrics(() =>
      fetch(base + path, {
        headers: { Authorization: 'Bearer ' + GH_TOKEN },
        signal: AbortSignal.timeout(15000),
      }),
    );
  const current = await get('/runs/' + RUN_ID);
  const history = await get(
    '/workflows/pr-main.yml/runs?status=completed&per_page=50&event=' +
      current.event,
  );
  const samples = [];
  const rows = [
    '### CI duration and runner consumption',
    '',
    '| Run | Result | Full | Elapsed (s) | Production (s) | Start delay (s) | Cold range (s) | Runner min | Rounded min | Setup min | npm | Playwright | Next |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  const minutes = (n) => (n / 60).toFixed(1);
  for (const run of [
    current,
    ...history.workflow_runs.filter(
      (r) => r.id !== current.id && r.conclusion !== 'cancelled',
    ),
  ]) {
    const jobs = [];
    for (let page = 1; ; page++) {
      const result = await get(
        '/runs/' + run.id + '/jobs?per_page=100&filter=all&page=' + page,
      );
      jobs.push(...result.jobs);
      if (jobs.length >= result.total_count || !result.jobs.length) break;
    }
    const m = measure(run, jobs);
    if (run.id !== current.id && !m.full) continue;
    samples.push({ ...m, result: run.conclusion });
    rows.push(
      '| ' +
        [
          '[#' + run.run_number + '](' + run.html_url + ')',
          run.conclusion,
          m.full ? 'yes' : 'no',
          m.elapsed,
          m.productionSeconds,
          m.startDelay,
          m.coldRange,
          minutes(m.runnerSeconds),
          m.roundedMinutes,
          minutes(m.installSeconds),
          m.cache.npm,
          m.cache.Playwright,
          m.cache.Next,
        ].join(' | ') +
        ' |',
    );
    if (run.id === current.id && m.elapsed >= budget)
      console.log(
        `::notice::CI reached the ${budgetMinutes}-minute threshold.`,
      );
    if (samples.filter((sample) => sample.full).length === windowSize) break;
  }
  const summary = fullRunSummary(samples);
  rows.splice(
    2,
    0,
    `Of the latest ${summary.runs} full runs for this event, ${summary.green} passed and ${summary.under} passed in under ${budgetMinutes} minutes. Successful runs have median ${summary.median ?? '—'} s and p90 ${summary.p90 ?? '—'} s.`,
    '',
  );
  rows.push(
    '',
    'Full runs include website validation, package acceptance and both browser lanes. Elapsed includes queueing, reruns and any deployments. Production spans the first production job start through the final deployment check. Start delay measures the longest wait from planning completion to a directly dependent job starting on the same attempt. Cold range spans the shortest to longest cold recovery job. Setup measures dependency installation including any concurrent database startup. Runner and setup times include each execution once, including reruns. Unchanged jobs copied into later attempts are counted once. Rounded minutes round up per job and estimate usage. Cache columns count hits over attempted restores.',
    '',
  );
  console.log(rows.join('\n'));
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, rows.join('\n'));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await report();
