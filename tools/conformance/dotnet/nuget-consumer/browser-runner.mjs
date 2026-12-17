import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  assertPackageIdentities,
  expectedPackageIdentities,
} from '../harness/package-reporter.ts';
import { run } from './prepare.mjs';
import { qualifyConsumer } from './qualify.mjs';
import { hashFile } from './verify.mjs';
import { qualifyConsumer as qualifyNpm } from '../live-consumer/qualify.mjs';
import { startLiveStaticServer } from '../harness/live-static-server.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(here, '../../../..');

/** Keeps raw Playwright failure artifacts alongside the private package evidence. */
export function packagePlaywrightArguments(config, evidence, kind) {
  return [
    path.join(repository, 'node_modules/playwright/cli.js'),
    'test',
    '--config',
    path.join(here, '..', config),
    '--output',
    path.join(evidence, `${kind}-playwright`),
  ];
}

/** Propagates the resolved private root to every package fixture and native wire-evidence sink. */
export function packageEvidenceEnvironment(evidence, kind) {
  return {
    HASHBROWN_PACKAGE_EVIDENCE_DIRECTORY: evidence,
    DOTNET_NATIVE_BROWSER_EVIDENCE: path.join(evidence, `${kind}-native`),
  };
}

const frameworks = ['react', 'angular'];

/** Require both one-worker invocations to prove the full pinned regression inventory. */
export function joinRegressionReports(reports, descriptor, npmMetadata) {
  const expected = expectedPackageIdentities('regressions');
  assert.equal(reports.length, frameworks.length);
  const outcomes = reports.flatMap((report, index) => {
    assert.equal(report.status, 'passed');
    assert.equal(report.descriptor, descriptor);
    assert.equal(report.npmMetadata, npmMetadata);
    assert.deepEqual(report.diagnostics, []);
    const identities = expected.filter(
      ([project]) => project === frameworks[index],
    );
    assertPackageIdentities(report.expected, identities);
    assertPackageIdentities(
      report.outcomes.map((row) => row.identity),
      identities,
    );
    for (const row of report.outcomes) {
      assert.equal(row.status, 'passed');
      assert.equal(row.expectedStatus, 'passed');
      assert.equal(row.retry, 0);
      assert.deepEqual(row.errors, []);
    }
    return report.outcomes;
  });
  return {
    status: 'passed',
    descriptor,
    npmMetadata,
    expected,
    outcomes,
    diagnostics: [],
  };
}

/** Runs the exact package suite with full NuGet/npm qualification on both sides and bounded owned static origins. */
export async function runPackageBrowser(args = process.argv.slice(2)) {
  let metadata;
  let npmMetadata = process.env.HASHBROWN_LOCAL_NATIVE_CONSUMER_METADATA;
  let split = false;
  let regressions = false;
  let smoke = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--regressions') regressions = true;
    else if (arg === '--split-frameworks') split = true;
    else if (arg === '--smoke') smoke = true;
    else if (arg === '--metadata') metadata = args[++index];
    else if (arg.startsWith('--metadata='))
      metadata = arg.slice('--metadata='.length);
    else if (arg === '--npm-metadata') npmMetadata = args[++index];
    else if (arg.startsWith('--npm-metadata='))
      npmMetadata = arg.slice('--npm-metadata='.length);
    else throw Error(`Unexpected package browser argument: ${arg}`);
  }
  assert.ok(
    !split || regressions,
    'Only regression tests support the PR split',
  );
  assert.ok(!(smoke && regressions), 'Select one package browser suite');
  assert.ok(
    metadata && path.isAbsolute(metadata),
    'Explicit NuGet metadata required',
  );
  assert.ok(
    npmMetadata && path.isAbsolute(npmMetadata),
    'Explicit already prepared npm metadata required',
  );
  const kind = regressions ? 'regressions' : smoke ? 'smoke' : 'matrix';
  // Concurrent PR suites must never overwrite one another's qualification logs.
  const qualify = (stage) =>
    qualifyConsumer(metadata, (command, args, cwd, environment) =>
      run(
        command,
        args,
        cwd,
        environment,
        path.join(cwd, 'logs', `${kind}-${stage}-qualification.log`),
      ),
    );
  const expected = await hashFile(metadata);
  const before = await qualify('before');
  const npmBefore = await qualifyNpm(npmMetadata);
  const servers = [];
  const evidenceDirectory =
    process.env.HASHBROWN_PACKAGE_EVIDENCE_DIRECTORY ??
    path.join(before.root, 'browser-reports');
  await fs.mkdir(evidenceDirectory, { recursive: true });
  const evidence = await fs.realpath(evidenceDirectory);
  assert.ok(
    evidence !== repository && !evidence.startsWith(repository + path.sep),
    'Private package evidence must remain outside the workspace',
  );
  let status = -1;
  let failure;
  try {
    const origins = {};
    for (const framework of ['react', 'angular']) {
      const server = await startLiveStaticServer(
        npmBefore.artifacts[framework],
      );
      servers.push(server);
      origins[framework] = server.url;
    }
    const environment = {
      ...process.env,
      HASHBROWN_DOTNET_HOST_MODE: 'package',
      HASHBROWN_DOTNET_CONSUMER_METADATA: metadata,
      HASHBROWN_DOTNET_CONSUMER_SHA256: expected,
      HASHBROWN_LOCAL_NATIVE_CONSUMER_METADATA: npmMetadata,
      HASHBROWN_PACKAGE_REACT_URL: origins.react,
      HASHBROWN_PACKAGE_ANGULAR_URL: origins.angular,
      HASHBROWN_PACKAGE_SUITE: kind,
      FixtureOrigins: `${origins.react},${origins.angular}`,
    };
    const config = regressions
      ? 'local-native-approval.playwright.config.ts'
      : smoke
        ? 'package-smoke.playwright.config.ts'
        : 'package.playwright.config.ts';
    const runSuite = async (framework) => {
      const scope = framework ? kind + '-' + framework : kind;
      const argv = packagePlaywrightArguments(config, evidence, scope);
      if (framework) argv.push('--project=' + framework);
      const outcome = path.join(evidence, scope + '-outcomes.json');
      const exit = await new Promise((accept, reject) => {
        const child = spawn(process.execPath, argv, {
          cwd: repository,
          env: {
            ...environment,
            ...packageEvidenceEnvironment(evidence, scope),
            HASHBROWN_PR_REGRESSION_FRAMEWORK: framework ?? '',
            HASHBROWN_PACKAGE_OUTCOME_REPORT: outcome,
            HASHBROWN_PACKAGE_SPAWN_REPORT: path.join(
              evidence,
              scope + '-spawns.jsonl',
            ),
          },
          stdio: 'inherit',
        });
        child.once('error', reject);
        child.once('exit', (code) => accept(code ?? -1));
      });
      assert.equal(exit, 0, `Package ${scope} failed`);
      if (framework) return JSON.parse(await fs.readFile(outcome, 'utf8'));
    };
    if (split) {
      // Drain both before postflight or shutting down either static origin.
      const settled = await Promise.allSettled(frameworks.map(runSuite));
      const reports = settled.map((result) => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
      });
      const combined = joinRegressionReports(reports, expected, npmMetadata);
      const spawns = await Promise.all(
        frameworks.map((framework) =>
          fs.readFile(
            path.join(evidence, kind + '-' + framework + '-spawns.jsonl'),
            'utf8',
          ),
        ),
      );
      await fs.writeFile(
        path.join(evidence, kind + '-spawns.jsonl'),
        spawns.map((text) => text.trim()).join('\n') + '\n',
      );
      await fs.writeFile(
        path.join(evidence, kind + '-outcomes.json'),
        JSON.stringify(combined, null, 2),
      );
    } else {
      await runSuite();
    }
    status = 0;
  } catch (error) {
    failure = error;
  } finally {
    for (const server of servers.reverse()) await server.stop();
    const after = await qualify('after');
    const npmAfter = await qualifyNpm(npmMetadata);
    assert.equal(
      await hashFile(metadata),
      expected,
      'Candidate descriptor changed during browser run',
    );
    assert.deepEqual(after, before, 'Candidate changed during browser run');
    assert.deepEqual(
      npmAfter,
      npmBefore,
      'npm installation changed during browser run',
    );
    await fs.writeFile(
      path.join(evidence, `${kind}-provenance.json`),
      JSON.stringify(
        {
          descriptor: expected,
          before,
          after,
          npmMetadata,
          npmBefore,
          npmAfter,
          status,
          failure: failure?.message,
        },
        null,
        2,
      ),
    );
  }
  if (failure) throw failure;
  assert.equal(status, 0, `Package ${kind} failed`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await runPackageBrowser();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
