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
  repos/sample/repo/actions/runs/42/artifacts*) cat "$RUNNER_TEMP/list.json" ;;
  repos/sample/repo/actions/artifacts/7/zip) cat "$RUNNER_TEMP/data.zip" ;;
  *) exit 8 ;;
esac
`,
    { mode: 0o755 },
  );
  const run = (artifacts, mode = 'nuget') => {
    writeFileSync(
      join(dir, 'list.json'),
      JSON.stringify({ total_count: artifacts.length, artifacts }),
    );
    execFileSync('python3', ['-I', 'scripts/download-artifacts.py', mode], {
      stdio: 'pipe',
      env: {
        ...process.env,
        PATH: dir + ':' + process.env.PATH,
        RUNNER_TEMP: dir,
        GITHUB_REPOSITORY: 'sample/repo',
        GITHUB_RUN_ID: '42',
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

test('browser evidence requires all fourteen named archives in separate directories', (t) => {
  const { dir, run, artifact } = fixture(t);
  const shards = ['candidate-cold-recovery', 'source-browser'].flatMap((kind) =>
    (kind === 'source-browser'
      ? [1, 2, 3, 4, 5, 6]
      : [1, 2, 3, 4, 5, 6, 7, 8]
    ).map((index) => ({
      ...artifact,
      name: `dotnet-${kind}-${index}`,
    })),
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
