import {
  writeFileSync,
  mkdtempSync,
  mkdirSync,
  symlinkSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Extractor, ExtractorConfig } from '@microsoft/api-extractor';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const project = process.argv[2];
if (!project || !/^[a-z]+$/.test(project)) {
  throw new Error('Expected a package name for API extraction.');
}
const configPath = join(root, 'packages', project, 'api-extractor.json');
const config = ExtractorConfig.loadFile(configPath);
const temporary = mkdtempSync(join(tmpdir(), 'hashbrown-api-'));

try {
  // TypeScript recognizes node_modules resolution as an external package.
  // Direct workspace paths incorrectly inline core into downstream reports.
  if (project !== 'core') {
    const scope = join(temporary, 'node_modules', '@hashbrownai');
    mkdirSync(scope, { recursive: true });
    symlinkSync(
      join(root, 'dist/packages/core'),
      join(scope, 'core'),
      'junction',
    );
    config.compiler.overrideTsconfig = {
      extends: join(root, 'packages', project, 'tsconfig.docs.json'),
      compilerOptions: {
        paths: {
          '@hashbrownai/core': [join(scope, 'core/index.d.ts')],
        },
      },
    };
  }
  const prepared = ExtractorConfig.prepare({
    configObject: config,
    configObjectFullPath: configPath,
    packageJsonFullPath: join(root, 'packages', project, 'package.json'),
  });
  const internals = [];
  const recordDiagnostic =
    project === 'core'
      ? (await import('./core-diagnostics.mts')).recordPrivateCoreDiagnostic
      : undefined;
  const result = Extractor.invoke(prepared, {
    localBuild: true,
    messageCallback(message) {
      recordDiagnostic?.(message, root, internals);
    },
  });
  if (project === 'core') {
    const reports = join(root, 'dist/reports');
    mkdirSync(reports, { recursive: true });
    writeFileSync(
      join(reports, 'core-api-internals.json'),
      JSON.stringify(internals, null, 2),
    );
  }
  process.exitCode = result.succeeded ? 0 : 1;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
