import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';
import { inventoryInstall } from './browser-inventory-install.mjs';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));

test('inventory uses only existing direct requirements with every pinned resolution intact', () => {
  const original = structuredClone(lock);
  const root = original.packages[''];

  const { manifest, lockfile } = inventoryInstall(lock);

  assert.deepEqual(manifest.dependencies, {
    '@ag-ui/core': root.dependencies['@ag-ui/core'],
    '@copilotkit/aimock': root.devDependencies['@copilotkit/aimock'],
    '@playwright/test': root.devDependencies['@playwright/test'],
    tsx: root.devDependencies.tsx,
    typescript: root.devDependencies.typescript,
    zod: root.dependencies.zod,
  });
  assert.deepEqual(lockfile.packages[''], manifest);
  assert.deepEqual({ ...lockfile.packages, '': root }, original.packages);
  assert.deepEqual(lock, original);
});

test('inventory refuses a missing requirement or a missing integrity digest', () => {
  const missing = structuredClone(lock);
  const unpinned = structuredClone(lock);
  delete missing.packages[''].devDependencies.tsx;
  delete unpinned.packages['node_modules/zod'].integrity;

  assert.throws(() => inventoryInstall(missing), /tsx/);
  assert.throws(() => inventoryInstall(unpinned), /zod/);
});

test('only the independent comparison uses the smaller install and still discovers every source test', () => {
  const { jobs } = parse(readFileSync('.github/workflows/pr-main.yml', 'utf8'));

  const { steps } = jobs['browser-inventory'];
  const install = steps.findIndex((step) =>
    step.run?.includes('browser-inventory-install.mjs'),
  );
  const compare = steps.findIndex((step) =>
    step.run?.includes('inventory.mjs'),
  );

  assert.ok(install >= 0 && compare > install);
  assert.match(steps[install].run, /npm ci --ignore-scripts/);
  assert.equal(steps[install]['continue-on-error'], undefined);
  assert.match(
    steps[compare].run,
    /playwright test --config tools\/conformance\/dotnet\/dotnet.playwright.config.ts --list --reporter=json >/,
  );
  for (const key of ['candidate-cold-recovery', 'dotnet-source-browser']) {
    assert.ok(
      jobs[key].steps.some((step) => step.run?.includes('npm ci || status=1')),
    );
    assert.ok(
      !jobs[key].steps.some((step) =>
        step.run?.includes('browser-inventory-install.mjs'),
      ),
    );
  }
});
