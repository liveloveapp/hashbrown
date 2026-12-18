import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const workflow = () =>
  readFileSync(
    resolve(import.meta.dirname, '../../.github/workflows/deploy.yml'),
    'utf8',
  );
const step = (source: string, name: string) =>
  source.split(`- name: ${name}\n`)[1]?.split('\n      - name: ')[0] ?? '';

test('only successful production www uploads run the remote docs audit before recording deployment success', () => {
  const source = workflow();
  const verification = step(source, 'Verify production documentation');

  expect(verification).toContain("matrix.key == 'www'");
  expect(verification).toContain("inputs.environment == 'production'");
  expect(verification).toContain("steps.deploy.outcome == 'success'");
  expect(verification).toContain('npx nx verify-deployment www');
  expect(verification).toContain('steps.deploy.outputs.url');
  expect(verification).toContain('inputs.ref');
  expect(
    source.indexOf('- name: Verify production documentation'),
  ).toBeLessThan(source.indexOf('- name: Record deployment status'));
});

test('the actual Vercel build receives the expected full revision and failed audits retain diagnostics', () => {
  const source = workflow();

  expect(step(source, 'Build with Vercel')).toContain(
    'VERCEL_GIT_COMMIT_SHA: ${{ inputs.ref }}',
  );
  expect(
    step(source, 'Upload production documentation verification'),
  ).toContain('always()');
  expect(
    step(source, 'Upload production documentation verification'),
  ).toContain('dist/docs-deployment');
  expect(step(source, 'Record deployment status')).toContain(
    'steps.docs-verification.outcome',
  );
  expect(step(source, 'Record deployment status')).toContain(
    'docs-deployment-status.ts',
  );
  expect(step(source, 'Record deployment status')).toContain(
    "DEPLOYMENT_CANCELLED: ${{ job.status == 'cancelled' }}",
  );
});

test('remote verification is an uncached Nx target without a local build dependency', () => {
  const project = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'),
  );
  const target = project.targets['verify-deployment'];

  expect(target).toMatchObject({
    cache: false,
    options: { command: 'tsx www/src/tools/verify-docs-deployment.ts' },
  });
  expect(target.dependsOn ?? []).toEqual([]);
});

test('Vercel receives all GitHub metadata through the supported long option', () => {
  const deploy = step(workflow(), 'Deploy to Vercel');

  expect(deploy).not.toMatch(/\s-m\s/);
  expect(
    [...deploy.matchAll(/--meta "?([a-zA-Z]+)=/g)].map((m) => m[1]),
  ).toEqual([
    'githubDeployment',
    'githubCommitRef',
    'githubCommitSha',
    'githubCommitRepo',
    'githubOrg',
    'githubRepo',
    'githubCommitOrg',
  ]);
});

test('production reuses pinned Chromium and must launch it before deployment even on cache hits', () => {
  const source = workflow();
  const cache = step(source, 'Restore documentation audit browser');
  const launch = step(source, 'Install documentation audit browser');

  expect(cache).toContain('actions/cache/restore@v6');
  expect(cache).toContain('playwright-${{ runner.os }}-${{ runner.arch }}-');
  expect(cache).toContain('steps.playwright.outputs.version');
  expect(launch).toContain('npx playwright install chromium');
  expect(launch).toContain('chromium.launch()');
  expect(launch).toContain('npx playwright install-deps chromium');
  expect(launch).not.toContain('cache-hit');
  expect(source.indexOf(launch)).toBeLessThan(
    source.indexOf('- name: Create GitHub deployment'),
  );
});

test('website e2e requires both built-site reports and Workbench verification independently', () => {
  const { targets } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'),
  );

  expect(targets.e2e.dependsOn).toEqual(['site-reports', 'workbench-check']);
  expect(targets['site-reports'].dependsOn).toEqual(['build']);
  expect(targets['site-reports'].cache).toBe(false);
  expect(targets['site-reports'].options.commands).toEqual([
    'tsx www/src/tools/route-report.ts',
    'tsx www/src/tools/mobile-layout-report.ts',
    'tsx www/src/tools/diagram-report.ts',
  ]);
});

test('production requires successful CI and deploys the checked main revision', () => {
  const project = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../project.json'), 'utf8'),
  );
  const source = readFileSync(
    resolve(import.meta.dirname, '../../.github/workflows/pr-main.yml'),
    'utf8',
  );

  const production = source
    .split('\n  production:\n')[1]
    .split('\n    secrets:')[0];

  expect(production).toContain('needs: [ci, targets]');
  expect(production).toContain("needs.ci.result == 'success'");
  expect(production).toContain("github.ref == 'refs/heads/main'");
  expect(production).toContain('ref: ${{ github.sha }}');
  expect(project.targets.test.inputs).toContain(
    '{workspaceRoot}/.github/workflows/pr-main.yml',
  );
});
