import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import { selectCiSetup } from './ci-selection';

const readWorkflow = (name: string) =>
  parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8'));

test('validation runs on ordinary PR updates and main without label events', () => {
  const workflow = readWorkflow('pr-main');

  const events = workflow.on;

  expect(events).toEqual({
    workflow_dispatch: null,
    pull_request: {
      branches: ['main'],
      types: ['opened', 'synchronize', 'reopened'],
    },
    push: { branches: ['main'] },
  });
});

test('label previews schedule only trusted preview labels in independent concurrency', () => {
  const validation = readWorkflow('pr-main');
  const workflow = readWorkflow('preview-label');

  const jobs = workflow.jobs;

  expect(workflow.on).toEqual({
    pull_request: { branches: ['main'], types: ['labeled'] },
  });
  expect(workflow.permissions).toEqual({ contents: 'read' });
  expect(workflow.concurrency.group).toBe(
    'preview-label-${{ github.event.pull_request.number }}-${{ github.event.label.name }}',
  );
  expect(workflow.concurrency.group).not.toBe(validation.concurrency.group);
  expect(workflow.concurrency['cancel-in-progress']).toBe(true);
  expect(Object.keys(jobs)).toEqual(['targets', 'preview']);
  expect(jobs.targets.if).toBe(
    "github.event.label.name == 'preview' && github.event.pull_request.head.repo.full_name == github.repository && github.event.pull_request.user.login != 'dependabot[bot]'",
  );
  expect(jobs.preview.needs).toEqual(['targets']);
  expect(jobs.preview.uses).toBe('./.github/workflows/deploy.yml');
  expect(jobs.preview.with).toEqual({
    environment: 'preview',
    targets: '${{ needs.targets.outputs.matrix }}',
    ref: '${{ github.event.pull_request.head.sha }}',
    branch: '${{ github.event.pull_request.head.ref }}',
  });
  expect(jobs.preview.permissions).toEqual({
    contents: 'read',
    deployments: 'write',
  });
  expect(jobs.preview.secrets).toBe('inherit');
  expect(JSON.stringify(workflow)).not.toMatch(/PR Gate|NX_CLOUD_ACCESS_TOKEN/);
});

test('both callers share target selection with explicit PR and main inputs', () => {
  const validation = readWorkflow('pr-main');
  const labels = readWorkflow('preview-label');
  const selection = readWorkflow('select-deployment-targets');

  const targetJobs = [validation.jobs.targets, labels.jobs.targets];

  for (const job of targetJobs) {
    expect(job.uses).toBe('./.github/workflows/select-deployment-targets.yml');
    expect(job.with).toEqual({
      event: '${{ github.event_name }}',
      base: '${{ github.event.pull_request.base.sha }}',
      head: '${{ github.event.pull_request.head.sha }}',
    });
    expect(job.secrets).toBeUndefined();
  }
  expect(Object.keys(selection.on)).toEqual(['workflow_call']);
  expect(selection.on.workflow_call.outputs.matrix.value).toBe(
    '${{ jobs.targets.outputs.matrix }}',
  );
  expect(selection.permissions).toEqual({ contents: 'read' });
  expect(selection.jobs.targets.outputs.matrix).toBe(
    '${{ steps.select.outputs.matrix }}',
  );
  expect(selection.jobs.targets.steps[0].if).toBe(
    "inputs.event == 'pull_request'",
  );
  expect(selection.jobs.targets.steps[0].with).toMatchObject({
    'fetch-depth': 0,
    'persist-credentials': false,
  });
  const select = selection.jobs.targets.steps.find(
    (step: { id?: string }) => step.id === 'select',
  );
  expect(select.env).toMatchObject({
    EVENT: '${{ inputs.event }}',
    BASE: '${{ inputs.base }}',
    HEAD: '${{ inputs.head }}',
    NX_DAEMON: 'false',
  });
  expect(select.run).toContain('if [[ "$EVENT" != "pull_request" ]]');
  expect(select.run).toContain('"$BASE...$HEAD"');
  expect(select.run).toContain(
    '\\.github/workflows/(pr-main|deploy|preview-label|select-deployment-targets)\\.yml',
  );
  expect(select.run).toContain('--affected --base="$BASE" --head="$HEAD"');
  expect(JSON.parse(selection.env.DEPLOY_TARGETS)).toEqual([
    {
      key: 'www',
      dir: '.',
      project_id_secret: 'VERCEL_PROJECT_ID_WWW',
      builder: 'vercel',
      root: 'www',
    },
    {
      key: 'atc',
      dir: 'examples/atc',
      project_id_secret: 'VERCEL_PROJECT_ID_ATC',
    },
    {
      key: 'lifecycle',
      dir: 'tools/lifecycle',
      project_id_secret: 'VERCEL_PROJECT_ID_LIFECYCLE',
      optional: true,
    },
    {
      key: 'marketing',
      dir: 'tools/marketing',
      project_id_secret: 'VERCEL_PROJECT_ID_MARKETING',
      optional: true,
    },
    {
      key: 'workbench',
      dir: 'tools/workbench',
      project_id_secret: 'VERCEL_PROJECT_ID_WORKBENCH',
      optional: true,
    },
  ]);
  expect(validation.env).toBeUndefined();
  expect(JSON.stringify(selection)).not.toMatch(
    /NX_CLOUD_ACCESS_TOKEN|PR Gate/,
  );
});

test('ordinary previews and production still await validation and PR Gate requires success', () => {
  const workflow = readWorkflow('pr-main');

  const jobs = workflow.jobs;

  expect(jobs.preview.needs).toEqual(['ci', 'targets']);
  expect(jobs.production.needs).toEqual(['ci', 'targets']);
  for (const job of [jobs.preview, jobs.production]) {
    expect(job.if).toContain("needs.ci.result == 'success'");
    expect(job.if).toContain("needs.targets.result == 'success'");
  }
  expect(jobs.targets.if).toContain(
    "contains(github.event.pull_request.labels.*.name, 'preview')",
  );
  expect(jobs.targets.if).toContain(
    'github.event.pull_request.head.repo.full_name == github.repository',
  );
  expect(jobs.targets.if).toContain(
    "github.event.pull_request.user.login != 'dependabot[bot]'",
  );
  expect(jobs.targets.if).toContain("github.ref == 'refs/heads/main'");
  expect(jobs['pr-gate'].name).toBe('PR Gate');
  expect(jobs['pr-gate'].needs).toEqual([
    'ci',
    'targets',
    'preview',
    'candidate-cold-recovery',
    'dotnet-source-browser',
    'browser-inventory',
  ]);
  expect(jobs['pr-gate'].steps[0].env.CI_RESULT).toBe('${{ needs.ci.result }}');
  expect(jobs['pr-gate'].steps[0].run).toMatch(
    /if \[\[ "\$CI_RESULT" != "success" \]\]; then[\s\S]*?exit 1/,
  );
  expect(jobs.validation.env.NX_CLOUD_ACCESS_TOKEN).toBe(
    "${{ github.ref == 'refs/heads/main' && github.ref_protected && github.event_name != 'pull_request' && secrets.NX_CLOUD_ACCESS_TOKEN || '' }}",
  );
  expect(jobs['dotnet-package'].steps).toContainEqual({
    name: 'Run required .NET package acceptance',
    env: {
      HASHBROWN_HISTORICAL_DOTNET_ROOT:
        '${{ runner.temp }}/hashbrown-historical-sdk',
    },
    run: 'npx nx package-pr-acceptance dotnet-conformance',
  });
});

test('candidate cold recovery uses existing affected selection in an independent pinned bounded job', () => {
  const { jobs } = readWorkflow('pr-main');
  const job = jobs['candidate-cold-recovery'];

  expect(jobs.validation['timeout-minutes']).toBe(90);
  expect(jobs.ci.outputs.dotnet).toBe('${{ needs.plan.outputs.dotnet }}');
  expect(job).toBeDefined();
  expect(job.needs).toEqual(['plan']);
  expect(job.if).toBe(
    "${{ !cancelled() && needs.plan.result == 'success' && needs.plan.outputs.dotnet == 'true' }}",
  );
  expect(job['runs-on']).toBe('ubuntu-latest');
  expect(job['timeout-minutes']).toBe(300);
  expect(job.env.DOTNET_TEST_POSTGRES).toBe(
    jobs.validation.env.DOTNET_TEST_POSTGRES,
  );
  const steps = job.steps as {
    uses?: string;
    with?: Record<string, unknown>;
    run?: string;
    if?: string;
  }[];
  expect(
    steps.find((step) => step.uses === 'actions/checkout@v7')?.with?.[
      'persist-credentials'
    ],
  ).toBe(false);
  expect(
    steps.find((step) => step.uses === 'actions/setup-node@v7')?.with?.[
      'node-version-file'
    ],
  ).toBe('.nvmrc');
  expect(
    steps.find((step) => step.uses === 'actions/setup-dotnet@v6')?.with?.[
      'dotnet-version'
    ],
  ).toBe('10.0.405');
  expect(steps.some((step) => step.run?.includes('npm ci || status=1'))).toBe(
    true,
  );
  const scripts = steps.map((step) => step.run ?? '').join('\n');
  expect(scripts).toContain('postgres:18');
  expect(job.env.PG_CONTAINER).toBe('hashbrown-postgres-cold');
  expect(scripts).toContain('npx playwright install chromium');
  expect(scripts).toContain('candidate-consumer/ci.mjs');
  expect(scripts).toContain('--shard="$shard/8" --parallel-preparation');
  expect(scripts).toContain('--evidence=');
  expect(scripts).not.toMatch(
    /--pilot|--smoke|--regressions|live-provider|credentials|nx affected/,
  );
  const upload = steps.find(
    (step) => step.uses === 'actions/upload-artifact@v7',
  );
  expect(upload?.if).toBe('always()');
  expect(upload?.with).toEqual({
    name: 'dotnet-candidate-cold-recovery-${{ matrix.first }}',
    path: 'test-results/dotnet-candidate-recovery-${{ matrix.first }}',
    'retention-days': 7,
    'if-no-files-found': 'error',
    'include-hidden-files': true,
  });
  expect(
    steps.some(
      (step) =>
        step.if === 'always()' &&
        String(step.run).includes('docker rm --force hashbrown-postgres-cold'),
    ),
  ).toBe(true);
  expect(JSON.stringify(job)).not.toMatch(
    /secrets\.|secrets:|deployments|live-provider-e2e/,
  );
});

test('PR aggregate requires actual candidate success exactly when the existing dotnet selection requires it', () => {
  const { jobs } = readWorkflow('pr-main');
  const step = jobs['pr-gate'].steps[0];
  const execute = (required: string, result: string) => {
    try {
      execFileSync('bash', ['-c', step.run], {
        env: {
          PATH: process.env['PATH'],
          CI_RESULT: 'success',
          TARGETS_RESULT: 'skipped',
          PREVIEW_RESULT: 'skipped',
          CANDIDATE_REQUIRED: required,
          CANDIDATE_RESULT: result,
          SOURCE_BROWSER_RESULT: 'success',
          INVENTORY_RESULT: required === 'true' ? 'success' : 'skipped',
        },
        stdio: 'pipe',
      });
      return true;
    } catch {
      return false;
    }
  };

  expect(step.env.CANDIDATE_REQUIRED).toBe('${{ needs.ci.outputs.dotnet }}');
  expect(step.env.CANDIDATE_RESULT).toBe(
    '${{ needs.candidate-cold-recovery.result }}',
  );
  expect(execute('true', 'success')).toBe(true);
  expect(execute('false', 'skipped')).toBe(true);
  expect(execute('false', 'success')).toBe(true);
  for (const [required, result] of [
    ['true', 'skipped'],
    ['true', 'failure'],
    ['true', 'cancelled'],
    ['false', 'failure'],
    ['false', 'cancelled'],
    ['', 'success'],
    ['unexpected', 'success'],
  ]) {
    expect({ required, result, passed: execute(required, result) }).toEqual({
      required,
      result,
      passed: false,
    });
  }
  expect(jobs.preview.needs).toEqual(['ci', 'targets']);
  expect(jobs.production.needs).toEqual(['ci', 'targets']);
});

test('full source .NET browser qualification has its own selected pinned uncached worker and owned database', () => {
  const workflow = readWorkflow('pr-main');
  const job = workflow.jobs['dotnet-source-browser'];

  expect(job).toBeDefined();
  expect(job.needs).toEqual(['plan']);
  expect(job.if).toBe(
    "${{ !cancelled() && needs.plan.result == 'success' && needs.plan.outputs.dotnet == 'true' }}",
  );
  expect(job['runs-on']).toBe('ubuntu-latest');
  expect(job['timeout-minutes']).toBe(300);
  expect(job.env).toMatchObject({
    DOTNET_TEST_POSTGRES: workflow.jobs.validation.env.DOTNET_TEST_POSTGRES,
    HASHBROWN_DOTNET_HOST_MODE: 'source',
    NX_NO_CLOUD: 'true',
    NX_DAEMON: 'false',
    NX_PARALLEL: '1',
    PLAYWRIGHT_JSON_OUTPUT_FILE:
      'test-results/dotnet-source-browser/report.json',
  });
  const steps = job.steps as {
    name?: string;
    uses?: string;
    with?: Record<string, unknown>;
    run?: string;
    if?: string;
  }[];
  expect(
    steps.find((step) => step.uses === 'actions/checkout@v7')?.with?.[
      'persist-credentials'
    ],
  ).toBe(false);
  expect(
    steps.find((step) => step.uses === 'actions/setup-node@v7')?.with?.[
      'node-version-file'
    ],
  ).toBe('.nvmrc');
  expect(
    steps.find((step) => step.uses === 'actions/setup-dotnet@v6')?.with?.[
      'dotnet-version'
    ],
  ).toBe('10.0.405');
  expect(steps.some((step) => step.run?.includes('npm ci || status=1'))).toBe(
    true,
  );
  const scripts = steps.map((step) => step.run ?? '').join('\n');
  expect(scripts).toContain('postgres:18');
  expect(job.env.PG_CONTAINER).toBe('hashbrown-postgres-source');
  expect(scripts).toContain(
    'docker exec "$PG_CONTAINER" pg_isready -h 127.0.0.1 -U postgres',
  );
  expect(scripts).toContain('npx playwright install chromium');
  const sourceRun = steps.find((step) =>
    step.run?.includes('npx nx provider-e2e'),
  );
  expect(sourceRun?.run).toBe(
    'npx nx provider-e2e dotnet-conformance --skipNxCache --reporter=list,json --shard=${{ matrix.shard }}/4 --workers=2',
  );
  expect(scripts).not.toMatch(
    /--grep|--project|--retries|--timeout|--smoke|--pilot|--regressions|live-provider|nx affected/,
  );
  const upload = steps.find(
    (step) => step.uses === 'actions/upload-artifact@v7',
  );
  expect(upload?.if).toBe('always()');
  expect(upload?.with?.name).toBe('dotnet-source-browser-${{ matrix.shard }}');
  expect(upload?.with?.path).toContain('test-results/dotnet-source-browser');
  expect(upload?.with?.path).toContain('test-results/conformance/dotnet');
  expect(upload?.with?.path).toContain('playwright-report/conformance/dotnet');
  expect(upload?.with?.['if-no-files-found']).toBe('error');
  expect(
    steps.some(
      (step) =>
        step.if === 'always()' &&
        step.run?.includes('docker rm --force hashbrown-postgres-source'),
    ),
  ).toBe(true);
  expect(JSON.stringify(job)).not.toMatch(
    /secrets\.|secrets:|deployments|NX_CLOUD_ACCESS_TOKEN|HASHBROWN_DOTNET_CONSUMER_METADATA|candidate-consumer|prepare-live-consumer/,
  );
});

test('actual PR Gate Bash requires both independent .NET results and rejects unknown affected selections', () => {
  const { jobs } = readWorkflow('pr-main');
  const step = jobs['pr-gate'].steps[0];
  const execute = (
    required: string,
    candidate: string,
    source: string,
    ci = 'success',
    inventory = 'success',
  ) => {
    try {
      execFileSync('bash', ['-c', step.run], {
        env: {
          PATH: process.env['PATH'],
          CI_RESULT: ci,
          TARGETS_RESULT: 'skipped',
          PREVIEW_RESULT: 'skipped',
          CANDIDATE_REQUIRED: required,
          CANDIDATE_RESULT: candidate,
          SOURCE_BROWSER_RESULT: source,
          INVENTORY_RESULT: inventory,
        },
        stdio: 'pipe',
      });
      return true;
    } catch {
      return false;
    }
  };

  for (const selection of ['true', 'false', '', 'invalid'])
    for (const candidate of ['success', 'failure', 'cancelled', 'skipped', ''])
      for (const source of ['success', 'failure', 'cancelled', 'skipped', '']) {
        const expected =
          selection === 'true'
            ? candidate === 'success' && source === 'success'
            : selection === 'false' &&
              ['success', 'skipped'].includes(candidate) &&
              ['success', 'skipped'].includes(source);
        expect({
          selection,
          candidate,
          source,
          passed: execute(selection, candidate, source),
        }).toEqual({ selection, candidate, source, passed: expected });
      }
  expect(step.env.SOURCE_BROWSER_RESULT).toBe(
    '${{ needs.dotnet-source-browser.result }}',
  );
  for (const result of ['failure', 'cancelled', 'skipped', ''])
    expect(execute('true', 'success', 'success', 'success', result)).toBe(
      false,
    );
  for (const ci of ['failure', 'cancelled', 'skipped', ''])
    expect(execute('true', 'success', 'success', ci)).toBe(false);
});

test('feature dispatch retains full affected graph selection without weakening the eight-project source browser contract', () => {
  const workflow = readWorkflow('pr-main');
  const selection = workflow.jobs.plan.steps.find(
    (step: { id?: string }) => step.id === 'setup',
  );
  const config = readFileSync(
    'tools/conformance/dotnet/dotnet.playwright.config.ts',
    'utf8',
  );
  const project = JSON.parse(
    readFileSync('tools/conformance/dotnet/project.json', 'utf8'),
  );

  expect(workflow.on.workflow_dispatch).toBeNull();
  expect(selection.run).toContain(
    'npx nx affected -t lint,test,typecheck,build,e2e,install-pack-e2e,example-e2e,package-pr-acceptance --graph=',
  );
  expect(selection.run).toContain('select-ci-setup.ts');
  // Keep this check in the planner even when conformance itself isn't affected.
  expect(selection.run).toContain(
    `jq -e '.targets.e2e == {"executor":"nx:noop","dependsOn":["site-reports","workbench-check"]}' www/project.json`,
  );
  expect(workflow.jobs.targets.if).toContain("github.ref == 'refs/heads/main'");
  expect(workflow.jobs.production.if).toContain(
    "github.ref == 'refs/heads/main'",
  );
  expect(
    selectCiSetup(['core:build', 'dotnet-conformance:build']),
  ).toMatchObject({ dotnet: true });
  expect(selectCiSetup(['core:build', 'www:build'])).toMatchObject({
    dotnet: false,
  });
  expect(
    selectCiSetup(['dotnet-conformance:package-pr-acceptance']),
  ).toMatchObject({ dotnet: true, browser: true });
  expect(project.targets['provider-e2e'].cache).toBe(false);
  expect(project.targets['provider-e2e'].options.command).toBe(
    'playwright test --config tools/conformance/dotnet/dotnet.playwright.config.ts',
  );
  expect(project.targets['provider-e2e'].dependsOn).toContainEqual({
    projects: ['runtime-smoke-react', 'runtime-smoke-angular'],
    target: 'build',
  });
  for (const contract of [
    "testDir: resolve(__dirname, 'specs')",
    'workers: 1',
    'retries: 0',
    'timeout: 30_000',
    'expect: { timeout: 5_000 }',
    "['chat-completions', 'responses']",
    "['react', 'angular']",
    "['openai', 'azure']",
  ])
    expect(config).toContain(contract);
  expect(config).not.toMatch(/testMatch:|grep:|shard:|fullyParallel: true/);
});

test('npm tag pushes and manual retries validate the full release group before publishing', () => {
  const workflow = readWorkflow('npm-publish');
  const job = workflow.jobs.publish;
  const nightly = readWorkflow('nightly').jobs.dotnet;
  const roots: string[] = JSON.parse(readFileSync('nx.json', 'utf8')).release
    .projects;
  const packages = roots
    .map(
      (root) => JSON.parse(readFileSync(root + '/project.json', 'utf8')).name,
    )
    .join(' ');
  const steps = job.steps as {
    if?: string;
    run?: string;
    env?: Record<string, string>;
  }[];

  const checks = steps.filter((step) => step.run?.includes('lint,test'));
  const commands = steps.map((step) => step.run?.trim());
  const publish = commands.findIndex((run) =>
    run?.startsWith('npx nx release publish'),
  );

  expect(workflow.on.push).toEqual({ tags: ['npm/preview', 'npm/latest'] });
  expect(workflow.on.workflow_dispatch.inputs.release_tag.required).toBe(true);
  expect(job.services.postgres).toEqual(nightly.services.postgres);
  expect(checks).toHaveLength(1);
  expect(checks[0].if).toBeUndefined();
  expect(checks[0].env?.DOTNET_TEST_POSTGRES).toBe(
    nightly.env.DOTNET_TEST_POSTGRES,
  );
  expect(checks[0].run?.trim().split('\n')).toEqual([
    'npx nx run-many -t lint,test -p ' +
      packages +
      ' dotnet-conformance vercel-bootstrap --parallel=3',
    'npx nx run react:eslint:lint',
  ]);
  expect(JSON.stringify(steps)).not.toMatch(/nx-set-shas|nx affected/);
  expect(steps.indexOf(checks[0])).toBeLessThan(publish);
  expect(commands.slice(publish - 2, publish + 2)).toEqual([
    'node scripts/verify-release-versions.mjs',
    'npx nx run-many -t build -p ' + packages + ' --parallel=3',
    'npx nx release publish --tag=${{ steps.channel.outputs.dist_tag }} --access=public --parallel=1',
    'node scripts/verify-npm-release.mjs --tag=${{ steps.channel.outputs.dist_tag }}',
  ]);
});

test('npm preview, latest and manual runs select the intended distribution tag', () => {
  const job = readWorkflow('npm-publish').jobs.publish;
  const channel = job.steps.find(
    (step: { id?: string }) => step.id === 'channel',
  );

  const directory = mkdtempSync(join(tmpdir(), 'npm-channel-'));
  const select = (ref: string) => {
    const output = join(directory, ref.replace('/', '-'));
    execFileSync('bash', ['-ec', channel.run], {
      env: { GITHUB_REF_NAME: ref, GITHUB_OUTPUT: output },
    });
    return readFileSync(output, 'utf8').trim();
  };

  try {
    expect(select('npm/preview')).toBe('dist_tag=next');
    expect(select('npm/latest')).toBe('dist_tag=latest');
    expect(select('main')).toBe('dist_tag=latest');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CI and npm jobs isolate the current SDK from the exact historical SDK', () => {
  const validation = readWorkflow('pr-main');
  const nightly = readWorkflow('nightly');
  const currentSdk = JSON.parse(
    readFileSync('tools/conformance/dotnet/global.json', 'utf8'),
  ).sdk;
  const historical = readFileSync(
    'tools/conformance/dotnet/nuget-consumer/published-recovery-baseline.mjs',
    'utf8',
  );
  const jobs = [
    validation.jobs.validation,
    validation.jobs['candidate-cold-recovery'],
    validation.jobs['dotnet-source-browser'],
    validation.jobs['dotnet-package'],
    nightly.jobs.dotnet,
    readWorkflow('npm-publish').jobs.publish,
  ];
  const fullCachePaths = [
    'tools/conformance/dotnet/packages.lock.json',
    'packages/dotnet/packages.lock.json',
    'tools/conformance/dotnet/global.json',
    'packages/dotnet/global.json',
    'tools/conformance/dotnet/tests/fixtures/pre-extraction-host.json',
  ];
  const dependencyPaths = [
    fullCachePaths,
    fullCachePaths,
    fullCachePaths,
    fullCachePaths,
    ['tools/conformance/dotnet/packages.lock.json'],
    ['tools/conformance/dotnet/packages.lock.json'],
  ];

  expect(currentSdk.version).toBe('10.0.405');
  expect(currentSdk.rollForward).toBe('latestPatch');
  expect(historical).toContain("'10.0.402'");
  expect(historical).toContain(
    'Historical helper SDK must be exactly 10.0.402',
  );
  for (const [index, job] of jobs.entries()) {
    const setupSteps = job.steps.filter((step: { uses?: string }) =>
      step.uses?.startsWith('actions/setup-dotnet@'),
    );
    const needsBaseline =
      job === validation.jobs['dotnet-package'] || job === nightly.jobs.dotnet;
    expect(setupSteps).toHaveLength(needsBaseline ? 2 : 1);
    const setup = setupSteps.at(-1);
    if (needsBaseline) {
      expect(setupSteps[0].with['dotnet-version']).toBe('10.0.402');
      expect(setupSteps[0].env.DOTNET_INSTALL_DIR).toBe(
        '${{ runner.temp }}/hashbrown-historical-sdk',
      );
      expect(
        job.steps.find((step: { run?: string }) =>
          step.run?.includes('nx package-'),
        )?.env?.HASHBROWN_HISTORICAL_DOTNET_ROOT,
      ).toBe(setupSteps[0].env.DOTNET_INSTALL_DIR);
    }

    expect(setup.uses).toBe('actions/setup-dotnet@v6');
    expect(setup.env).toEqual({
      DOTNET_INSTALL_DIR: '${{ runner.temp }}/hashbrown-dotnet-sdk',
    });
    expect(setup.with['dotnet-version']).toBe(currentSdk.version);
    expect(Object.keys(setup.with).sort()).toEqual([
      'cache',
      'cache-dependency-path',
      'dotnet-version',
    ]);
    expect(setup.with.cache).toBe(
      job === validation.jobs.validation
        ? "${{ matrix.lane == 'projects' || matrix.lane == 'runtime' }}"
        : job === validation.jobs['candidate-cold-recovery'] ||
            job === validation.jobs['dotnet-package'] ||
            job === validation.jobs['dotnet-source-browser']
          ? "${{ github.job != 'candidate-cold-recovery' }}"
          : true,
    );
    expect(setup.with['cache-dependency-path'].trim().split(/\r?\n/)).toEqual(
      dependencyPaths[index],
    );
  }
  expect(
    jobs[0].steps.find(
      (step: { uses?: string }) => step.uses === 'actions/setup-dotnet@v6',
    ).if,
  ).toBe(
    'contains(fromJSON(\'["projects","runtime","starter"]\'), matrix.lane) && steps.setup.outputs.dotnet == \'true\'',
  );
  expect(jobs[0].env.PG_CONTAINER).toContain(
    'contains(fromJSON(\'["projects","runtime","starter"]\'), matrix.lane) && needs.plan.outputs.dotnet == \'true\'',
  );
  expect(
    jobs[0].steps.find(
      (step: { name: string }) => step.name === 'Stop PostgreSQL',
    ).if,
  ).toBe("always() && env.PG_CONTAINER != ''");
});

test('cold artifact upload preserves hidden allowlisted receipts without broadening other uploads', () => {
  const workflow = readWorkflow('pr-main');
  const job = workflow.jobs['candidate-cold-recovery'];
  const uploads = job.steps.filter(
    (step: { uses?: string }) => step.uses === 'actions/upload-artifact@v7',
  );
  const exporter = readFileSync(
    'tools/conformance/dotnet/candidate-consumer/ci.mjs',
    'utf8',
  );

  expect(uploads).toHaveLength(2);
  for (const [index, key] of ['first', 'second'].entries()) {
    const suffix = '${{ matrix.' + key + ' }}';
    expect(uploads[index].if).toBe('always()');
    expect(uploads[index].with).toEqual({
      name: 'dotnet-candidate-cold-recovery-' + suffix,
      path: 'test-results/dotnet-candidate-recovery-' + suffix,
      'retention-days': 7,
      'if-no-files-found': 'error',
      'include-hidden-files': true,
    });
  }
  expect(exporter).toContain('\\.last-run\\.json');
  for (const [id, other] of Object.entries(workflow.jobs)) {
    if (id === 'candidate-cold-recovery') continue;
    for (const step of (
      other as { steps?: { uses?: string; with?: Record<string, unknown> }[] }
    ).steps ?? []) {
      if (step.uses === 'actions/upload-artifact@v7')
        expect(step.with?.['include-hidden-files']).toBeUndefined();
    }
  }
});

test('NuGet qualification runs the historical helper with an isolated original SDK', () => {
  const steps = readWorkflow('nuget-publish').jobs.qualify.steps;
  const setups = steps.filter(
    (s: { uses?: string }) => s.uses === 'actions/setup-dotnet@v6',
  );

  expect(
    setups.map(
      (s: { with: Record<string, string> }) =>
        s.with['dotnet-version'] ?? s.with['global-json-file'],
    ),
  ).toEqual(['10.0.402', 'tools/conformance/dotnet/global.json']);
  expect(setups[0].env.DOTNET_INSTALL_DIR).toBe(
    '${{ runner.temp }}/hashbrown-historical-sdk',
  );
  expect(
    steps.find((s: { run?: string }) =>
      s.run?.includes('nx package-acceptance'),
    )?.env?.HASHBROWN_HISTORICAL_DOTNET_ROOT,
  ).toBe(setups[0].env.DOTNET_INSTALL_DIR);
});

test('the same affected revisions and graph select every parallel validation job', () => {
  const { jobs } = readWorkflow('pr-main');
  const setup = (job: typeof jobs.plan) =>
    job.steps.find((step: { id?: string }) => step.id === 'setup');

  expect(jobs.plan.outputs).toMatchObject({
    base: '${{ steps.setup.outputs.base }}',
    head: '${{ steps.setup.outputs.head }}',
    dotnet: '${{ steps.setup.outputs.dotnet }}',
  });
  expect(setup(jobs.plan).run).toContain('$NX_BASE');
  expect(setup(jobs.plan).run).toContain('$NX_HEAD');
  expect(jobs.validation.needs).toEqual(['plan']);
  expect(jobs.validation.env).toMatchObject({
    NX_BASE: '${{ needs.plan.outputs.base }}',
    NX_HEAD: '${{ needs.plan.outputs.head }}',
  });
  expect(setup(jobs.validation)).toEqual(setup(jobs.plan));
  expect(jobs['dotnet-package'].needs).toEqual(['plan']);
  expect(jobs['dotnet-package'].if).toBe(jobs['candidate-cold-recovery'].if);
  expect(jobs['dotnet-package'].env.DOTNET_TEST_POSTGRES).toBe(
    jobs.validation.env.DOTNET_TEST_POSTGRES,
  );
  expect(jobs['dotnet-package'].steps).toContainEqual(
    expect.objectContaining({
      uses: 'actions/upload-artifact@v7',
      if: 'always()',
      with: expect.objectContaining({
        name: 'dotnet-package-acceptance',
        'if-no-files-found': 'error',
      }),
    }),
  );
});

test('validation requires the selected package suite before deployment or PR approval', () => {
  const { jobs } = readWorkflow('pr-main');
  const join = jobs.ci.steps[0];
  const passes = (
    required: string,
    result: string,
    validation = 'success',
    plan = 'success',
  ) => {
    try {
      execFileSync('bash', ['-c', join.run], {
        env: {
          PATH: process.env['PATH'],
          PLAN: plan,
          VALIDATION: validation,
          DOTNET: required,
          PACKAGE_RESULT: result,
        },
        stdio: 'pipe',
      });
      return true;
    } catch {
      return false;
    }
  };

  expect(jobs.ci.needs).toEqual(['plan', 'validation', 'dotnet-package']);
  expect(jobs.ci.if).toBe('${{ !cancelled() }}');
  expect(join.env).toEqual({
    PLAN: '${{ needs.plan.result }}',
    VALIDATION: '${{ needs.validation.result }}',
    DOTNET: '${{ needs.plan.outputs.dotnet }}',
    PACKAGE_RESULT: '${{ needs.dotnet-package.result }}',
  });
  for (const selected of ['true', 'false', '', 'invalid']) {
    for (const result of ['success', 'failure', 'skipped', 'cancelled', '']) {
      expect(passes(selected, result)).toBe(
        (selected === 'true' && result === 'success') ||
          (selected === 'false' && result === 'skipped'),
      );
    }
  }
  for (const result of ['failure', 'skipped', 'cancelled', '']) {
    expect(passes('true', 'success', result)).toBe(false);
    expect(passes('true', 'success', 'success', result)).toBe(false);
  }
});

test('Next restores only compiler caches for affected builds before Nx starts', () => {
  const { jobs } = readWorkflow('pr-main');
  const steps = jobs.validation.steps as {
    name: string;
    uses?: string;
    run?: string;
    if?: string;
    with?: Record<string, string>;
  }[];
  const cache = steps.find(
    (step) => step.name === 'Cache Next.js compiler data',
  );
  const prepare = steps.find(
    (step) => step.name === 'Initialize Next.js compiler cache',
  );
  const build = steps.findIndex((step) => step.name === 'Validate website');

  expect(cache?.uses).toBe('actions/cache@v6');
  expect(cache?.if).toBe(
    "matrix.lane == 'website' && steps.setup.outputs.website == 'true'",
  );
  expect(cache?.with?.path.trim().split('\n')).toEqual([
    'www/.next/cache/turbopack',
    'www/.next/cache/.tsbuildinfo',
  ]);
  const prefix = cache?.with?.['restore-keys'].trim();
  expect(prefix).toContain('runner.os');
  expect(prefix).toContain('runner.arch');
  expect(prefix).toContain(
    "hashFiles('.nvmrc', 'package-lock.json', 'www/next.config.ts', 'www/tsconfig.json')",
  );
  expect(cache?.with?.key).toBe(prefix + '${{ github.sha }}');
  expect(prepare?.if).toBe(cache?.if);
  expect(prepare?.run).toBe('mkdir -p www/.next/cache/turbopack');
  const restore = steps.findIndex((step) => step === cache);
  const initialize = steps.findIndex((step) => step === prepare);
  expect(restore).toBeGreaterThanOrEqual(0);
  expect(restore).toBeLessThan(initialize);
  expect(initialize).toBeLessThan(build);
});

test('every independent browser shard and the full inventory check are mandatory', () => {
  const { jobs } = readWorkflow('pr-main');
  const groups = ['candidate-cold-recovery', 'dotnet-source-browser'];

  const cold = jobs[groups[0]];
  const source = jobs[groups[1]];
  expect(cold.name).toBe(
    '.NET candidate cold recovery (${{ matrix.first }} + ${{ matrix.second }})',
  );
  expect(cold.strategy).toEqual({
    'fail-fast': false,
    matrix: {
      include: [1, 2, 3, 4].map((first) => ({ first, second: first + 4 })),
    },
  });
  expect(source.strategy).toEqual({
    'fail-fast': false,
    matrix: { shard: [1, 2, 3, 4] },
  });
  expect(JSON.stringify(source.steps)).toContain(
    '--shard=${{ matrix.shard }}/4',
  );
  for (const id of groups)
    expect(jobs[id]['continue-on-error']).toBeUndefined();
  expect(jobs['browser-inventory'].needs).toEqual(['plan', ...groups]);
  expect(jobs['pr-gate'].needs).toContain('browser-inventory');
  expect(jobs['pr-gate'].steps[0].env.INVENTORY_RESULT).toBe(
    '${{ needs.browser-inventory.result }}',
  );
});

test('validation splits independent work while retaining every selected Nx target', () => {
  const { jobs } = readWorkflow('pr-main');
  const steps = jobs.validation.steps as {
    name: string;
    run: string;
    if?: string;
  }[];
  const commands = (name: string) => steps.find((step) => step.name === name);

  expect(jobs.validation.strategy).toEqual({
    'fail-fast': false,
    matrix: { lane: '${{ fromJSON(needs.plan.outputs.lanes) }}' },
  });
  expect(commands('Validate affected projects')?.run).toContain(
    '--exclude="$EXCLUDE"',
  );
  expect(commands('Validate starter')?.run).toContain(
    'npx nx run-many -t lint,test,typecheck,build,e2e,install-pack-e2e -p dotnet-starter',
  );
  expect(commands('Run affected conformance suites')?.if).toBe(
    "matrix.lane == 'examples'",
  );
  expect(commands('Check affected selection')?.run).toContain(
    'test "$LANES" = "$SELECTED_LANES"',
  );
});

test('package upgrade can archive the immutable historical host revision', () => {
  const { jobs } = readWorkflow('pr-main');

  const checkout = jobs['dotnet-package'].steps.find(
    (step: { uses?: string }) => step.uses === 'actions/checkout@v7',
  );

  expect(checkout.with).toEqual({
    'fetch-depth': 0,
    'persist-credentials': false,
  });
});

test('website and starter runners preserve the entire affected target set and browser setup', () => {
  const { jobs } = readWorkflow('pr-main');
  const steps = jobs.validation.steps as {
    name: string;
    run: string;
    if?: string;
  }[];
  const targets = 'lint,test,typecheck,build,e2e,install-pack-e2e';

  const website = steps.find((step) => step.name === 'Validate website');
  const projects = steps.find(
    (step) => step.name === 'Validate affected projects',
  );

  const atc = steps.find(
    (step) =>
      step.name === 'Validate libraries and ATC in their selected groups',
  );
  expect(atc?.if).toBe("matrix.lane == 'atc' || matrix.lane == 'libraries'");
  expect(atc).toMatchObject({
    env: { PROJECTS: '${{ steps.setup.outputs[matrix.lane] }}' },
  });
  expect(projects).toMatchObject({
    env: { EXCLUDE: '${{ steps.setup.outputs.exclude }}' },
  });
  expect(atc?.run).toContain(
    'npx nx run-many -t ' + targets + ' -p "$PROJECTS" ',
  );
  expect(
    steps.find((s) => s.name === 'Install and check Playwright Chromium')?.if,
  ).toContain('"atc"');
  expect(website?.if).toBe("matrix.lane == 'website'");
  // The local e2e target has no work beyond these two dependencies.
  const { targets: site } = JSON.parse(
    readFileSync('www/project.json', 'utf8'),
  );
  expect(site.e2e).toEqual({
    executor: 'nx:noop',
    dependsOn: ['site-reports', 'workbench-check'],
  });
  expect(website?.run).toContain(
    'npx nx run-many -t ' +
      targets.replace(',e2e,', ',site-reports,') +
      ' -p www',
  );
  const workbench = steps.find((step) => step.name === 'Validate Workbench');
  expect(workbench?.run).toBe('npx nx workbench-check www');
  expect(workbench?.if).toBe(
    "matrix.lane == 'workbench' || (matrix.lane == 'projects' && steps.setup.outputs.dotnet == 'false' && contains(fromJSON(needs.plan.outputs.lanes), 'website'))",
  );
  for (const name of [
    'Cache Playwright browsers',
    'Install and check Playwright Chromium',
  ]) {
    expect(steps.find((step) => step.name === name)?.if).toContain(
      '"workbench"',
    );
  }
  expect(projects?.run).toContain(
    'npx nx affected -t ' + targets + ' --exclude="$EXCLUDE"',
  );
  expect(
    steps.find((step) => step.name === 'Install and check Playwright Chromium')
      ?.if,
  ).toContain('"website"');
});

test('each PostgreSQL runner pulls the same immutable image and fails closed on registry or startup failure', () => {
  const { jobs } = readWorkflow('pr-main');
  const runners = [
    'validation',
    'dotnet-package',
    'candidate-cold-recovery',
    'dotnet-source-browser',
  ].map((key) => jobs[key]);
  const steps = runners.map((job) =>
    job.steps.find(
      (step: { name: string }) => step.name === 'Install dependencies',
    ),
  );
  const run = steps[0].run;
  const simulate = (failure: string) =>
    spawnSync(
      'bash',
      [
        '-c',
        `
    npm() { [[ "$*" == ci ]]; }
    docker() {
      echo "$*"
      case "$1" in
        pull) [[ "$FAIL" != both && ( "$FAIL" != first || "$2" == public.ecr.aws/* ) ]] ;;
        run) [[ "$FAIL" != start ]] ;;
        exec) return 0 ;;
        *) return 1 ;;
      esac
    }
    ${run}
  `,
      ],
      { encoding: 'utf8', env: { PG_CONTAINER: 'fixture', FAIL: failure } },
    );

  const direct = simulate('none');
  const fallback = simulate('first');
  const unavailable = simulate('both');
  const startup = simulate('start');

  expect(runners.map((job) => job.env.PG_CONTAINER)).toEqual([
    expect.stringContaining("'hashbrown-postgres'"),
    'hashbrown-postgres',
    'hashbrown-postgres-cold',
    'hashbrown-postgres-source',
  ]);
  expect(steps.every((step) => step.run === run)).toBe(true);
  expect(direct.status).toBe(0);
  expect(direct.stdout).not.toContain('public.ecr.aws');
  expect(fallback.status).toBe(0);
  const [primary, mirror, launch, ready] = fallback.stdout.trim().split('\n');
  expect(primary).toMatch(
    /^pull docker.io\/library\/postgres:18@sha256:[a-f0-9]{64}$/,
  );
  expect(mirror).toBe(primary.replace('docker.io', 'public.ecr.aws/docker'));
  expect(launch).toContain('--pull=never --name fixture');
  expect(launch.endsWith(mirror.slice(5))).toBe(true);
  expect(ready).toBe('exec fixture pg_isready -h 127.0.0.1 -U postgres');
  expect(unavailable.status).not.toBe(0);
  expect(unavailable.stdout).not.toContain('run ');
  expect(startup.status).not.toBe(0);
  expect(startup.stdout).not.toContain('exec ');
});

test('the runtime job requires its shared build and all three isolated partitions even if one fails', () => {
  const { jobs } = readWorkflow('pr-main');
  const step = jobs.validation.steps.find(
    (s: { name?: string }) => s.name === 'Validate runtime partitions',
  );
  const simulate = (fail: string, starter = true) =>
    spawnSync(
      'bash',
      [
        '-c',
        `
    docker() { echo "$*"; }
    npx() {
      echo "$* \${HASHBROWN_RUNTIME_PARTITION:-build} $DOTNET_TEST_POSTGRES"
      [[ "$FAIL" != "\${HASHBROWN_RUNTIME_PARTITION:-build}" ]]
    }
    ${step.run}
  `,
      ],
      {
        encoding: 'utf8',
        env: {
          DOTNET_TEST_POSTGRES: jobs.validation.env.DOTNET_TEST_POSTGRES,
          HAS_STARTER: String(starter),
          FAIL: fail,
        },
      },
    );

  expect(step.if).toBe("matrix.lane == 'runtime'");
  expect(step['continue-on-error']).toBeUndefined();
  expect(step.env.HAS_STARTER).toContain(
    "contains(fromJSON(needs.plan.outputs.lanes), 'starter')",
  );
  expect(simulate('handoff', false).status).toBe(1);
  const fallback = simulate('none', false);
  expect(fallback.status).toBe(0);
  expect(fallback.stdout).toContain('Database=runtime_handoff');
  expect(fallback.stdout.match(/nx test-runtime/g)).toHaveLength(4);
  const buildFailed = simulate('build');
  expect(buildFailed.status).not.toBe(0);
  expect(buildFailed.stdout).not.toContain('test-runtime');
  for (const failure of ['none', 'approval', 'recovery', 'sessions']) {
    const result = simulate(failure);
    expect(result.status).toBe(failure === 'none' ? 0 : 1);
    const rows = result.stdout.trim().split('\n');
    expect(rows[0]).toContain('nx build dotnet-conformance');
    expect(
      rows.filter((row) => row.startsWith('nx test-runtime')),
    ).toHaveLength(3);
    for (const lane of ['approval', 'recovery', 'sessions']) {
      expect(rows).toContain(
        'exec hashbrown-postgres createdb -U postgres runtime_' + lane,
      );
      expect(rows).toContain(
        'nx test-runtime dotnet-conformance --excludeTaskDependencies ' +
          lane +
          ' ' +
          jobs.validation.env.DOTNET_TEST_POSTGRES.replace(
            'Database=postgres',
            'Database=runtime_' + lane,
          ),
      );
    }
  }
});

test('starter preparation overlaps independent archives but never consumes either after a failure', () => {
  const job = readWorkflow('pr-main').jobs.validation;
  const step = job.steps.find((s: { name?: string }) =>
    s.name?.startsWith('Prepare exact archives'),
  );
  const targets = ['prepare-candidate-npm', 'prepare-candidate-nuget'];
  const run = (failure: string) => {
    const root = mkdtempSync(join(tmpdir(), 'starter-parallel-'));
    try {
      return spawnSync(
        'bash',
        [
          '-c',
          `
        npx() {
          local task="$2"
          echo "$task"
          if [[ "$task" == prepare-candidate ]]; then
            test -f "$RUNNER_TEMP/prepare-candidate-npm.done" && test -f "$RUNNER_TEMP/prepare-candidate-nuget.done"
            return
          fi
          touch "$RUNNER_TEMP/$task"
          for i in {1..100}; do
            if [[ -f "$RUNNER_TEMP/prepare-candidate-npm" && -f "$RUNNER_TEMP/prepare-candidate-nuget" ]]; then
              touch "$RUNNER_TEMP/$task.done"
              [[ "$task" != "$FAIL" ]]
              return
            fi
            sleep 0.01
          done
          return 2
        }
        ${step.run}
      `,
        ],
        {
          encoding: 'utf8',
          env: {
            PATH: process.env['PATH'],
            RUNNER_TEMP: root,
            GITHUB_ENV: join(root, 'result'),
            FAIL: failure,
          },
        },
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  const success = run('');
  const failures = targets.map(run);

  expect(success.status).toBe(0);
  expect(success.stdout.trim().split('\n').at(-1)).toBe('prepare-candidate');
  for (const failure of failures) {
    expect(failure.status).not.toBe(0);
    expect(failure.stdout.trim().split('\n').sort()).toEqual(targets);
  }
});

test('a failed dependency install or database startup fails the joint setup after both finish', () => {
  const install = readWorkflow('pr-main').jobs['dotnet-package'].steps.find(
    (step: { name: string }) => step.name === 'Install dependencies',
  );
  const simulate = (failure: string) =>
    spawnSync(
      'bash',
      [
        '-c',
        `
    npm() { echo "$*"; [[ "$FAIL" != npm ]]; }
    docker() { echo "$*"; [[ "$FAIL" != docker ]]; }
    ${install.run}
  `,
      ],
      { encoding: 'utf8', env: { PG_CONTAINER: 'fixture', FAIL: failure } },
    );

  const results = ['none', 'npm', 'docker'].map(simulate);

  expect(results.map((result) => result.status)).toEqual([0, 1, 1]);
  for (const result of results) {
    expect(result.stdout).toContain('ci');
    expect(result.stdout).toContain('pull docker.io/');
  }
});

test('production reuses only compatible Next compiler state and prefers the exact revision', () => {
  const validation = readWorkflow('pr-main').jobs.validation.steps;
  const deploy = readWorkflow('deploy').jobs.deploy.steps;

  const writer = validation.find(
    (s: { name: string }) => s.name === 'Cache Next.js compiler data',
  );
  const reader = deploy.find(
    (s: { name: string }) => s.name === 'Restore Next.js compiler data',
  );

  expect(reader?.uses).toBe('actions/cache/restore@v6');
  expect(reader.if).toContain("inputs.environment == 'production'");
  expect(reader.if).toContain("matrix.key == 'www'");
  expect(reader.with).toEqual({
    path: writer.with.path,
    key: writer.with.key.replace('github.sha', 'inputs.ref'),
    'restore-keys': writer.with['restore-keys'],
  });
  expect(deploy.indexOf(reader)).toBeLessThan(
    deploy.findIndex((s: { name: string }) => s.name === 'Build with Vercel'),
  );
});

test('isolated database runners keep sync enabled and use a bounded in-memory volume for disposable data', () => {
  const { jobs } = readWorkflow('pr-main');

  for (const job of [
    jobs.validation,
    jobs['candidate-cold-recovery'],
    jobs['dotnet-source-browser'],
    jobs['dotnet-package'],
  ]) {
    const install = job.steps.find(
      (step: { name: string }) => step.name === 'Install dependencies',
    );

    expect(install.run).toContain('--tmpfs /var/lib/postgresql:rw,size=2g');
    expect(install.run).not.toMatch(
      /fsync|synchronous_commit|full_page_writes|--no-sync/,
    );
  }
});

test('cold pairs keep independent workspaces, databases and receipts and drain both failures', () => {
  const job = readWorkflow('pr-main').jobs['candidate-cold-recovery'];
  const step = job.steps.find((s: { run?: string }) =>
    s.run?.includes('candidate-consumer/ci.mjs'),
  );
  const root = mkdtempSync(join(tmpdir(), 'cold-pair-'));
  try {
    const script = `
      set -euo pipefail
      mkdir -p "$GITHUB_WORKSPACE"
      cd "$GITHUB_WORKSPACE"
      docker() { echo "db $*"; }
      node() {
        echo "start $PWD $DOTNET_TEST_POSTGRES $*"
        [[ "$*" == *"--shard=$FAIL/8"* ]] && return 1
        sleep 0.02
        echo "done $PWD"
      }
      ${step.run}
    `;
    const attempts = ['0', '1', '5'].map((fail) =>
      spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          PG_CONTAINER: 'pg',
          GITHUB_WORKSPACE: join(root, 'repo'),
          RUNNER_TEMP: root,
          DOTNET_TEST_POSTGRES: 'Database=postgres',
          FIRST: '1',
          SECOND: '5',
          FAIL: fail,
        },
      }),
    );

    expect(step.env).toEqual({
      FIRST: '${{ matrix.first }}',
      SECOND: '${{ matrix.second }}',
    });
    expect(attempts.map((r) => r.status)).toEqual([0, 1, 1]);
    for (const [i, result] of attempts.entries()) {
      const rows = result.stdout
        .split('\n')
        .filter((row) => row.startsWith('start '));
      expect(new Set(rows.map((row) => row.split(' ')[1])).size).toBe(2);
      expect(result.stdout.match(/^done /gm)).toHaveLength(i === 0 ? 2 : 1);
      for (const shard of [1, 5]) {
        expect(result.stdout).toContain(
          'db exec pg createdb -U postgres cold_' + shard,
        );
        expect(rows).toContainEqual(
          expect.stringContaining(
            'Database=cold_' +
              shard +
              ' --import tsx tools/conformance/dotnet/candidate-consumer/ci.mjs --evidence=' +
              join(
                root,
                'repo',
                'test-results',
                'dotnet-candidate-recovery-' + shard,
              ) +
              ' --shard=' +
              shard +
              '/8 --parallel-preparation',
          ),
        );
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the starter runner requires isolated handoff tests for graphs that also select runtime', () => {
  const job = readWorkflow('pr-main').jobs.validation;
  const step = job.steps.find(
    (s: { name: string }) => s.name === 'Validate runtime handoff',
  );

  expect(step?.if).toBe(
    "matrix.lane == 'starter' && contains(fromJSON(needs.plan.outputs.lanes), 'runtime')",
  );
  expect(step['continue-on-error']).toBeUndefined();
  expect(step.env.HASHBROWN_RUNTIME_PARTITION).toBe('handoff');
  expect(step.run).toContain('createdb -U postgres runtime_handoff');
  expect(step.run).toContain('Database=runtime_handoff');
  expect(step.run).toContain('npx nx test-runtime dotnet-conformance');
  expect(step.run).not.toContain('excludeTaskDependencies');
});

test('browser snapshots omit only documentation videos and keep the complete test tree', () => {
  const { jobs } = readWorkflow('pr-main');
  const snapshots = [
    'candidate-cold-recovery',
    'dotnet-source-browser',
    'browser-inventory',
  ];

  for (const key of snapshots) {
    expect(jobs[key].steps[0].with).toEqual({
      'persist-credentials': false,
      'sparse-checkout-cone-mode': false,
      'sparse-checkout':
        '/*\n!/www/public/video/docs/*.mp4\n!/www/public/video/docs/*.webm\n',
    });
  }
  for (const key of ['plan', 'validation', 'dotnet-package']) {
    expect(jobs[key].steps[0].with['sparse-checkout']).toBeUndefined();
  }
});
