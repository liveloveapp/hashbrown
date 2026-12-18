import {
  selectCiSetup,
  validationGroups,
  validationLanes,
} from './ci-selection';

test('source-only checks do not provision browsers or PostgreSQL', () => {
  const tasks = ['core:build', 'core:test', 'core:e2e', 'www:lint'];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: false,
    browser: false,
    python: false,
    website: false,
    starter: false,
  });
});

test('cached workbench verification still provisions a browser on a cache miss', () => {
  const tasks = ['www:workbench-check', 'www:build'];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: false,
    browser: true,
    python: false,
    website: true,
    starter: false,
  });
});

test('a .NET browser smoke needs both browser and database fixtures', () => {
  const tasks = [
    'dotnet-conformance:build',
    'dotnet-conformance:provider-smoke',
  ];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: true,
    browser: true,
    python: false,
    website: false,
    starter: false,
  });
});

test('a .NET HTTP contract run does not require browser installation', () => {
  const tasks = ['dotnet-conformance:test'];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: true,
    browser: false,
    python: false,
    website: false,
    starter: false,
  });
});

test('all browser suite entry points provision Chromium', () => {
  const tasks = ['atc-e2e:e2e', 'conformance:example-e2e', 'www:workbench-e2e'];

  const results = tasks.map((task) => selectCiSetup([task]));

  expect(results.every((result) => result.browser)).toBe(true);
});

test('packaged PR acceptance provisions PostgreSQL and Chromium', () => {
  const tasks = ['dotnet-conformance:package-pr-acceptance'];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: true,
    browser: true,
    python: false,
    website: false,
    starter: false,
  });
});

test('Pydantic producer and live browser execution require Python', () => {
  const tasks = ['install', 'test', 'consumer-test', 'example-e2e'].map(
    (target) => `pydantic-ai-conformance:${target}`,
  );

  const results = tasks.map((task) => selectCiSetup([task]));

  expect(results.every((result) => result.python)).toBe(true);
  expect(results.at(-1)?.browser).toBe(true);
});

test('Pydantic syntax and data-only report checks do not provision Python', () => {
  const tasks = [
    'pydantic-ai-conformance:lint',
    'pydantic-ai-conformance:build',
    'framework-conformance-program:test',
  ];

  const result = selectCiSetup(tasks);

  expect(result.python).toBe(false);
});

test('Python adapter packaging and all recipe targets provision Python', () => {
  const tasks = [
    ...['build', 'test', 'lint'].map((target) => `pydantic-ai:${target}`),
    ...[
      'install',
      'build',
      'test',
      'lint',
      'consumer-test',
      'example-e2e',
      'compatibility-baseline',
    ].map((target) => `pydantic-ai-recipe-conformance:${target}`),
  ];

  const results = tasks.map((task) => selectCiSetup([task]));

  expect(results.every((result) => result.python)).toBe(true);
  expect(
    selectCiSetup(['pydantic-ai-recipe-conformance:example-e2e']).browser,
  ).toBe(true);
});

test('actual starter build test and smoke provision explicit package qualification and browser fixtures', () => {
  const tasks = [
    'dotnet-starter:build',
    'dotnet-starter:test',
    'dotnet-starter:smoke',
  ];

  const results = tasks.map((task) => selectCiSetup([task]));

  expect(results).toEqual(
    tasks.map(() => ({
      dotnet: true,
      browser: true,
      python: false,
      website: false,
      starter: true,
    })),
  );
});

test('ordinary starter lint does not acquire packages databases or browsers', () => {
  const tasks = ['dotnet-starter:lint'];

  const result = selectCiSetup(tasks);

  expect(result).toEqual({
    dotnet: false,
    browser: false,
    python: false,
    website: false,
    starter: false,
  });
});

test('website compiler caching follows build tasks including named configurations', () => {
  const selected = [
    'www:build',
    'www:build:production',
    'www:lint',
    'angular:build',
  ];

  const results = selected.map((id) => selectCiSetup([id]).website);

  expect(results).toEqual([true, true, false, false]);
});

test('CI selects only necessary runners including configured example suites', () => {
  expect(validationLanes([])).toEqual(['projects']);
  expect(validationLanes(['conformance:example-e2e:ci'])).toEqual([
    'projects',
    'examples',
  ]);
  expect(
    validationLanes([
      'dotnet-starter:build',
      'dotnet-starter:test',
      'conformance:example-e2e',
    ]),
  ).toEqual(['projects', 'starter', 'examples']);
  expect(validationLanes(['dotnet-starter:lint'])).toEqual([
    'projects',
    'starter',
  ]);
});

test('website gets an isolated runner exactly when the graph includes its targets', () => {
  const tasks = [
    'www:build:production',
    'www:workbench-check',
    'dotnet-conformance:test-runtime',
  ];

  const lanes = validationLanes(tasks);

  expect(lanes).toEqual(['projects', 'website', 'workbench', 'runtime']);
  expect(validationLanes(['www:lint'])).toEqual(['projects', 'website']);
  expect(validationLanes(['www-other:test'])).toEqual(['projects']);
});

test('ATC end-to-end validation runs exactly once for any selected project target', () => {
  const tasks = ['atc-e2e:e2e:ci', 'atc-e2e:typecheck', 'atc-e2e:test'];

  const lanes = validationLanes(tasks);

  expect(lanes).toEqual(['projects', 'atc']);
  expect(validationLanes(['atc-e2e:lint'])).toEqual(lanes);
  expect(validationLanes(['atc:build', 'atc-e2e-other:test'])).toEqual([
    'projects',
  ]);
});

test('separates library and ATC targets once without sweeping in unrelated projects', () => {
  const tasks = [
    'core:test',
    'react:test',
    'openai:e2e',
    'react:build',
    'atc:build',
    'atc-server:lint',
    'atc-e2e:e2e',
    'react-other:lint',
  ];

  const groups = validationGroups(tasks);

  expect(groups).toEqual({
    libraries: ['core', 'openai', 'react'],
    atc: ['atc', 'atc-e2e', 'atc-server'],
  });
  expect(validationLanes(tasks)).toEqual(['projects', 'libraries', 'atc']);
  expect(
    validationGroups(['core:build', 'core:e2e', 'atc-e2e-other:test']),
  ).toEqual({ libraries: [], atc: [] });
});

test('dependency-only builds never schedule additional library suites', () => {
  const tasks = [
    'angular:build',
    'core:compile',
    'openai:build',
    'react:prepare',
    'www:build',
  ];

  const lanes = validationLanes(tasks);

  expect(lanes).toEqual(['projects', 'website']);
});

test('Workbench uses spare project capacity unless the same runner has .NET work', () => {
  const site = ['www:build', 'www:workbench-check', 'www:e2e'];

  const website = validationLanes(site);
  const full = validationLanes([...site, 'dotnet-conformance:test-runtime']);
  const backend = validationLanes(['dotnet-conformance:test-runtime']);

  expect(website).toEqual(['projects', 'website']);
  expect(full).toEqual(['projects', 'website', 'workbench', 'runtime']);
  expect(backend).toEqual(['projects', 'runtime']);
});
