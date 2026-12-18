import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';

const workflow = (name) =>
  parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8')).jobs;

test('only the inventory and qualified package consumers read same-run artifacts with verified digests', () => {
  const inventory = workflow('pr-main')['browser-inventory'];
  const release = workflow('nuget-publish');

  for (const [job, mode] of [
    [inventory, 'browser'],
    [release.publish, 'nuget'],
    [release['verify-public'], 'nuget'],
  ]) {
    assert.equal(job.permissions.actions, 'read');
    const index = job.steps.findIndex(
      (step) => step.run === 'python3 -I scripts/download-artifacts.py ' + mode,
    );
    assert.ok(index >= 0);
    assert.equal(job.steps[index].env.GH_TOKEN, '${{ github.token }}');
    assert.equal(job.steps[index]['continue-on-error'], undefined);
    assert.ok(
      index <
        job.steps.findIndex(
          (step) => step.id === 'proof' || step.run?.includes('inventory.mjs'),
        ),
    );
    assert.ok(
      !job.steps.some((step) =>
        step.uses?.startsWith('actions/download-artifact@'),
      ),
    );
  }
});

function fixture(t, file = 'nested/proof.json') {
  const dir = mkdtempSync(join(tmpdir(), 'artifact-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archive = join(dir, 'data.zip');
  execFileSync('python3', [
    '-I',
    '-c',
    'import sys,zipfile; zipfile.ZipFile(sys.argv[1],"w").writestr(sys.argv[2],"ok")',
    archive,
    file,
  ]);
  const digest =
    'sha256:' +
    createHash('sha256').update(readFileSync(archive)).digest('hex');
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
set -eu
test "$1" = api
case "$2" in
  'repos/sample/repo/actions/runs/42/jobs?per_page=100&filter=latest') list=jobs ;;
  'repos/sample/repo/actions/runs/42/artifacts?per_page=100') list=artifacts ;;
  repos/sample/repo/actions/artifacts/7/zip) cat "$RUNNER_TEMP/data.zip"; exit ;;
  *) exit 8 ;;
esac
test "$3" = --paginate
test "$4" = --slurp
cat "$RUNNER_TEMP/$list.json"
`,
    { mode: 0o755 },
  );
  const writePages = (key, items) => {
    const pages = Array.from(
      { length: Math.max(1, Math.ceil(items.length / 100)) },
      (_, index) => ({
        total_count: items.length,
        [key]: items.slice(index * 100, (index + 1) * 100),
      }),
    );
    writeFileSync(join(dir, key + '.json'), JSON.stringify(pages));
  };
  const run = (artifacts, mode = 'nuget', jobs) => {
    if (jobs) writePages('jobs', jobs);
    writePages('artifacts', artifacts);
    execFileSync('python3', ['-I', 'scripts/download-artifacts.py', mode], {
      stdio: 'pipe',
      env: {
        ...process.env,
        PATH: dir + ':' + process.env.PATH,
        RUNNER_TEMP: dir,
        GITHUB_REPOSITORY: 'sample/repo',
        GITHUB_RUN_ID: '42',
        GITHUB_RUN_ATTEMPT: jobs ? '2' : '1',
      },
    });
  };
  return {
    dir,
    run,
    artifact: { name: 'dotnet-package-release', id: 7, digest, expired: false },
  };
}

test('download rejects missing, ambiguous, expired and corrupt proofs before extraction', (t) => {
  const { dir, run, artifact } = fixture(t);

  for (const list of [
    [],
    [artifact, artifact],
    [{ ...artifact, expired: true }],
    [{ ...artifact, digest: null }],
    [{ ...artifact, digest: 'sha256:' + '0'.repeat(64) }],
  ]) {
    assert.throws(() => run(list));
  }
  run([artifact]);

  assert.equal(
    readFileSync(join(dir, 'qualified/nested/proof.json'), 'utf8'),
    'ok',
  );
});

test('download rejects paths outside the evidence directory', (t) => {
  const { run, artifact } = fixture(t, '../escaped');

  assert.throws(() => run([artifact]), /unsafe/i);
});

test('browser evidence requires all twelve named archives in separate directories', (t) => {
  const { dir, run, artifact } = fixture(t);
  const shards = ['candidate-cold-recovery', 'source-browser'].flatMap((kind) =>
    (kind === 'source-browser' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5, 6, 7, 8]).map(
      (index) => ({
        ...artifact,
        name: `dotnet-${kind}-${index}`,
      }),
    ),
  );

  assert.throws(() => run(shards.slice(1), 'browser'));
  assert.throws(() => run(shards.slice(0, -1), 'browser'));
  run(shards, 'browser');

  for (const { name } of shards)
    assert.equal(
      readFileSync(join(dir, 'inventories', name, 'nested/proof.json'), 'utf8'),
      'ok',
    );
});

function browserRetry(artifact) {
  const at = (minute) => '2026-12-18T02:' + minute + ':00Z';
  const jobs = [];
  const artifacts = [];
  for (const [prefix, name, count] of [
    ['candidate-cold-recovery', '.NET candidate cold recovery', 8],
    ['source-browser', '.NET full source browser qualification', 4],
  ]) {
    for (let index = 1; index <= count; index++) {
      const cold = prefix === 'candidate-cold-recovery';
      const retried = cold && (index === 1 || index === 5);
      if (!cold || index <= 4)
        jobs.push({
          name: name + ' (' + index + (cold ? ' + ' + (index + 4) : '') + ')',
          conclusion: 'success',
          started_at: at(retried ? '14' : '01'),
          completed_at: at(retried ? '22' : '07'),
        });
      artifacts.push({
        ...artifact,
        name: 'dotnet-' + prefix + '-' + index,
        created_at: at(retried ? '20' : '06'),
      });
    }
  }
  const old = { ...artifacts[0], id: 8, created_at: at('06') };
  return { jobs, artifacts, old };
}

test('browser retries find the successful upload and producer across pages', (t) => {
  const { run, artifact, dir } = fixture(t);
  const { jobs, artifacts, old } = browserRetry(artifact);
  const stale = Array.from({ length: 100 }, (_, i) => ({
    ...old,
    id: 100 + i,
    name: artifacts[i % artifacts.length].name,
    created_at: '2026-12-18T02:00:00Z',
  }));
  const otherJobs = stale.map(({ id }) => ({ name: 'Other job ' + id }));

  run([...stale, ...artifacts], 'browser', [...otherJobs, ...jobs]);

  assert.equal(
    readFileSync(
      join(dir, 'inventories', old.name, 'nested/proof.json'),
      'utf8',
    ),
    'ok',
  );
});

test('browser retries reject a second upload in the same producer window on a later page', (t) => {
  const { run, artifact } = fixture(t);
  const { jobs, artifacts, old } = browserRetry(artifact);
  const stale = Array.from({ length: 100 }, (_, i) => ({
    ...old,
    id: 100 + i,
  }));
  const duplicate = { ...artifacts[0], id: 9 };

  assert.throws(
    () => run([...artifacts, ...stale, duplicate], 'browser', jobs),
    /Expected exactly one current dotnet-candidate-cold-recovery-1 artifact/,
  );
});

test('retry requires the exact successful producer window for each original or rerun shard', (t) => {
  const { run, artifact } = fixture(t);
  const { jobs, artifacts, old } = browserRetry(artifact);
  const all = [old, ...artifacts];

  assert.throws(
    () => run([old, ...artifacts.slice(1)], 'browser', jobs),
    /exactly one/,
  );
  assert.throws(
    () => run([...all, artifacts[0]], 'browser', jobs),
    /exactly one/,
  );
  assert.throws(() => run(all, 'browser', jobs.slice(1)), /producer/);
  assert.throws(() => run(all, 'browser', [...jobs, jobs[0]]), /producer/);
  assert.throws(
    () =>
      run(all, 'browser', [
        { ...jobs[0], conclusion: 'failure' },
        ...jobs.slice(1),
      ]),
    /producer/,
  );
  assert.throws(
    () =>
      run(
        [{ ...artifacts[0], expired: true }, old, ...artifacts.slice(1)],
        'browser',
        jobs,
      ),
    /exactly one/,
  );
  run(all, 'browser', jobs);
});

test('the second cold shard must also come from the paired producer on a rerun', (t) => {
  const { run, artifact } = fixture(t);
  const { jobs, artifacts } = browserRetry(artifact);
  const stale = artifacts.map((item, index) =>
    index === 4 ? { ...item, created_at: '2026-12-18T02:06:00Z' } : item,
  );

  assert.throws(
    () => run(stale, 'browser', jobs),
    /current dotnet-candidate-cold-recovery-5 artifact/,
  );
});

test('a retried NuGet qualification cannot reuse stale archives or fall back on digest failure', (t) => {
  const { run, artifact } = fixture(t);
  const jobs = [
    {
      name: 'Qualify exact release archives',
      conclusion: 'success',
      started_at: '2026-12-18T02:14:00Z',
      completed_at: '2026-12-18T02:22:00Z',
    },
  ];
  const old = { ...artifact, id: 8, created_at: '2026-12-18T02:07:00Z' };
  const current = { ...artifact, created_at: '2026-12-18T02:21:00Z' };

  assert.throws(() => run([old], 'nuget', jobs), /exactly one/);
  assert.throws(
    () => run([old, { ...current, digest: null }], 'nuget', jobs),
    /SHA-256/,
  );
  run([current, old], 'nuget', jobs);
});
