import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Restrict npm's entry points to unfiltered Playwright discovery and receipt validation.
 * Keep every transitive resolution, optional platform package and checksum from the root lock.
 */
export function inventoryInstall(lock) {
  const root = lock.packages[''];
  const names = [
    '@ag-ui/core',
    '@copilotkit/aimock',
    '@playwright/test',
    'tsx',
    'typescript',
    'zod', // Optional peer imported by the AG-UI schemas at discovery time.
  ];
  const dependencies = Object.fromEntries(
    names.map((name) => {
      const spec = root.dependencies[name] ?? root.devDependencies[name];
      assert.ok(
        spec && lock.packages['node_modules/' + name]?.integrity,
        'Missing locked discovery dependency: ' + name,
      );
      return [name, spec];
    }),
  );
  const manifest = { name: lock.name, version: lock.version, dependencies };
  return {
    manifest,
    lockfile: { ...lock, packages: { ...lock.packages, '': manifest } },
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const { manifest, lockfile } = inventoryInstall(
    JSON.parse(readFileSync('package-lock.json', 'utf8')),
  );
  for (const [name, content] of [
    ['package.json', manifest],
    ['package-lock.json', lockfile],
  ]) {
    writeFileSync(join(process.argv[2], name), JSON.stringify(content), {
      flag: 'wx',
    });
  }
}
