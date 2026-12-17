import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const seconds = (start, end) => (Date.parse(end) - Date.parse(start)) / 1000;

/** Measure elapsed time separately from aggregate runner use. Skipped jobs consume no runner. */
export function measure(run, jobs) {
  const executed = jobs.filter(
    (job) => job.conclusion !== 'skipped' && job.started_at && job.completed_at,
  );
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
  return {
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

/** Fetch read-only job metadata. Never download or execute code or artifacts from the measured runs. */
async function report() {
  const { GITHUB_REPOSITORY, GH_TOKEN, RUN_ID, GITHUB_STEP_SUMMARY } =
    process.env;
  assert.match(RUN_ID, /^\d+$/);
  const base = 'https://api.github.com/repos/' + GITHUB_REPOSITORY + '/actions';
  const get = async (path) => {
    const response = await fetch(base + path, {
      headers: { Authorization: 'Bearer ' + GH_TOKEN },
      signal: AbortSignal.timeout(15000),
    });
    assert.ok(response.ok, 'Actions metrics API returned ' + response.status);
    return response.json();
  };
  const current = await get('/runs/' + RUN_ID);
  const history = await get(
    '/workflows/pr-main.yml/runs?status=completed&per_page=15&event=' +
      current.event,
  );
  const rows = [
    '### CI duration and runner consumption',
    '',
    '| Run | Result | Elapsed | Runner min | Rounded min | Install min | npm | Playwright | Next |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ];
  const minutes = (n) => (n / 60).toFixed(1);
  for (const run of [
    current,
    ...history.workflow_runs
      .filter((r) => r.id !== current.id && r.conclusion !== 'cancelled')
      .slice(0, 7),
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
    rows.push(
      '| ' +
        [
          '[#' + run.run_number + '](' + run.html_url + ')',
          run.conclusion,
          minutes(m.elapsed),
          minutes(m.runnerSeconds),
          m.roundedMinutes,
          minutes(m.installSeconds),
          m.cache.npm,
          m.cache.Playwright,
          m.cache.Next,
        ].join(' | ') +
        ' |',
    );
    if (run.id === current.id && m.elapsed >= 1200)
      console.log('::notice::CI reached the 20 minute threshold.');
  }
  rows.push(
    '',
    'Elapsed includes queueing and reruns. Runner and npm install times sum concurrent jobs. Rounded minutes round up per job and are an estimate of usage, not an invoice. Cache columns count hits over attempted restores.',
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
