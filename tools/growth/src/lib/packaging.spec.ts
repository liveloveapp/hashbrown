import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const root = resolve(import.meta.dirname, '../../../..');
const json = (path: string) =>
  JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const PACKAGES = [
  'core',
  'react',
  'angular',
  'openai',
  'anthropic',
  'azure',
  'bedrock',
  'google',
  'ollama',
  'typesafe',
];

test('in-repo manifests carry no lifecycle scripts', () => {
  const scripts = PACKAGES.map(
    (name) => json(`packages/${name}/package.json`).scripts?.postinstall,
  );

  expect(scripts).toEqual(PACKAGES.map(() => undefined));
  expect(json('package.json').scripts.postinstall).toBeUndefined();
});

test('every package build assembles the install collector after compile', () => {
  for (const name of PACKAGES) {
    const project = json(`packages/${name}/project.json`);

    expect(project.targets.build.options.command).toBe(
      `node tools/growth/install/assemble-package.mjs ${name}`,
    );
    expect(project.targets.build.dependsOn).toContain('compile');
    expect(project.targets.compile).toBeDefined();
  }
});

test('core reads the installation token through the imports map', () => {
  const pkg = json('packages/core/package.json');

  expect(pkg.imports['#development-install']).toEqual({
    development: {
      import: './development-install.mjs',
      require: './development-install.cjs',
      default: './development-install.mjs',
    },
    import: './development-install.null.mjs',
    require: './development-install.null.cjs',
    default: './development-install.null.mjs',
  });
  expect(pkg.files).toEqual(
    expect.arrayContaining(['install/*.cjs', 'development-install.*']),
  );
  expect(
    readFileSync(resolve(root, 'packages/core/build.config.cjs'), 'utf8'),
  ).toMatch(/external['"]?\s*:\s*\[\s*['"]#development-install['"]/);
  expect(
    json('tsconfig.base.json').compilerOptions.paths['#development-install'],
  ).toEqual(['packages/core/src/growth/development-install.default.ts']);
});

test('react and angular embed their published version', () => {
  for (const name of ['react', 'angular']) {
    const version = json(`packages/${name}/package.json`).version;

    const source = readFileSync(
      resolve(root, `packages/${name}/src/package-version.ts`),
      'utf8',
    );

    expect(
      source,
      'run: npx nx run-many -t prepare -p react angular, then commit',
    ).toContain(`export const PACKAGE_VERSION = ${JSON.stringify(version)};`);
    expect(
      json(`packages/${name}/project.json`).targets.compile.dependsOn,
    ).toContain('prepare');
  }
});

test('dependency-checks reads the compile target, not the assemble step', () => {
  const configured = [
    'core',
    'angular',
    'openai',
    'anthropic',
    'azure',
    'bedrock',
    'google',
    'typesafe',
  ];

  const missing = configured.filter(
    (name) =>
      !readFileSync(
        resolve(root, `packages/${name}/eslint.config.mjs`),
        'utf8',
      ).includes("buildTargets: ['compile']"),
  );

  expect(missing).toEqual([]);
});

test('core keeps null token modules in the repo so any resolver can load it', () => {
  const files = {
    'development-install.mjs': 'export const installationToken = null;\n',
    'development-install.null.mjs': 'export const installationToken = null;\n',
    'development-install.cjs':
      "'use strict';\nexports.installationToken = null;\n",
    'development-install.null.cjs':
      "'use strict';\nexports.installationToken = null;\n",
  };

  const contents = Object.fromEntries(
    Object.keys(files).map((name) => [
      name,
      readFileSync(resolve(root, 'packages/core', name), 'utf8'),
    ]),
  );

  expect(contents).toEqual(files);
});

test('every published package README links the Get unstuck form', () => {
  const links = Object.fromEntries(
    PACKAGES.map((name) => [
      name,
      readFileSync(
        resolve(root, `packages/${name}/README.md`),
        'utf8',
      ).includes('https://hashbrown.dev/unstuck'),
    ]),
  );

  expect(links).toEqual(
    Object.fromEntries(PACKAGES.map((name) => [name, true])),
  );
});
