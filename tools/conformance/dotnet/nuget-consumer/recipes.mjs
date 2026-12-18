import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { run } from './prepare.mjs';
import { qualifyConsumer } from './qualify.mjs';
import {
  IDENTITY,
  acceptsSdk,
  verifyConsumer,
  validateAssets,
  validateLock,
  validateDeps,
  validateEvaluation,
  validateImplementation,
  hashFile,
  safeFile,
} from './verify.mjs';

const source = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Validates the currently published installation instructions independently of candidate compilation. */
export function validateRecipePackage(text) {
  const references = [
    ...text.matchAll(
      /<PackageReference Include="([^"]+)" Version="([^"]+)"\s*\/>/g,
    ),
  ].map((match) => [match[1], match[2]]);
  assert.ok(
    text.includes(
      'https://www.nuget.org/packages/Hashbrown.AspNetCore/0.1.0-preview.1',
    ) &&
      text.includes(
        'dotnet add package Hashbrown.AspNetCore --version "[0.1.0-preview.1]" --source https://api.nuget.org/v3/index.json',
      ) &&
      text.includes(
        'dotnet restore --source https://api.nuget.org/v3/index.json --use-lock-file',
      ) &&
      text.includes(
        'dotnet restore --source https://api.nuget.org/v3/index.json --locked-mode',
      ) &&
      !/not published to NuGet.org/i.test(text),
    'Exact NuGet.org installation contract required',
  );
  assert.deepEqual(
    references,
    [['Hashbrown.AspNetCore', '[0.1.0-preview.1]']],
    'Recipe must reference exactly the published package',
  );
  assert.ok(
    text.includes('using Hashbrown.AspNetCore;'),
    'Public package namespace required',
  );
  assert.doesNotMatch(
    text,
    /<ProjectReference|<HintPath|Hashbrown.Conformance.Integration/,
  );
}

/** Selects the current exact candidate PackageReference without changing published installation prose. */
export function selectedRecipeProject(template, identity) {
  assert.deepEqual(
    identity,
    { id: IDENTITY.id, version: IDENTITY.version },
    'Exact current candidate identity required',
  );
  const reference =
    /<PackageReference Include="Hashbrown\.AspNetCore" Version="\[[^\]]+\]"\s*\/>/g;
  assert.equal(
    [...template.matchAll(reference)].length,
    1,
    'Exactly one SDK PackageReference required',
  );
  return template.replace(
    reference,
    `<PackageReference Include="${identity.id}" Version="[${identity.version}]" />`,
  );
}

/** Reads the mandatory anchored candidate pointer argument; artifact checks never pack. */
export function metadataArgument() {
  const index = process.argv.indexOf('--metadata');
  const metadata =
    index >= 0
      ? process.argv[index + 1]
      : process.argv
          .find((arg) => arg.startsWith('--metadata='))
          ?.slice('--metadata='.length);
  assert.ok(
    metadata && resolve(metadata) === metadata,
    'Absolute --metadata is required',
  );
  return metadata;
}

/** Keep documentation smoke diagnostics separate from concurrent upgrade checks. */
function runDocsSmoke(command, args, cwd, environment) {
  return run(
    command,
    args,
    cwd,
    environment,
    join(cwd, 'logs/docs-qualification-smoke.log'),
  );
}

/** Check the actual Rebuild inputs, including files generated after ResolveReferences. */
export function recipeCompilePaths(items, project, sdkRoot, version) {
  assert.ok(acceptsSdk(version, IDENTITY.sdk), 'Unexpected recipe SDK');
  const sdk = join(sdkRoot, 'sdk', version);
  const generated = [
    [
      'Consumer.GlobalUsings.g.cs',
      'Sdks/Microsoft.NET.Sdk/targets/Microsoft.NET.GenerateGlobalUsings.targets',
    ],
    [
      '.NETCoreApp,Version=v10.0.AssemblyAttributes.cs',
      'Microsoft.Common.CurrentVersion.targets',
    ],
    [
      'Consumer.AssemblyInfo.cs',
      'Sdks/Microsoft.NET.Sdk/targets/Microsoft.NET.GenerateAssemblyInfo.targets',
    ],
    [
      'Consumer.MvcApplicationPartsAssemblyInfo.cs',
      'Sdks/Microsoft.NET.Sdk.Razor/targets/Microsoft.NET.Sdk.Razor.MvcApplicationPartsDiscovery.targets',
    ],
  ];
  const expected = new Map([
    [join(project, 'Program.cs'), join(project, 'Consumer.csproj')],
    ...generated.map(([file, target]) => [
      join(project, 'obj/Release/net10.0', file),
      join(sdk, target),
    ]),
  ]);
  assert.equal(
    items.length,
    expected.size,
    'Recipe compile input count changed',
  );
  assert.deepEqual(
    new Map(items.map((item) => [item.FullPath, item.DefiningProjectFullPath])),
    expected,
    'Recipe compile sources or SDK targets changed',
  );
  return [...expected.keys()].map((file) =>
    join(basename(project), file.slice(project.length + 1)),
  );
}

/** Compiles every declared source against one isolated, locked candidate dependency closure. */
export async function compileRecipes(variants, metadata, kind) {
  const pointerHash = await hashFile(metadata);
  await qualifyConsumer(metadata, runDocsSmoke);
  assert.equal(await hashFile(metadata), pointerHash, 'Pointer changed');
  const pointer = JSON.parse(await fs.readFile(metadata, 'utf8'));
  const baseline = await verifyConsumer(pointer);
  const absolute = await fs.mkdtemp(join(baseline.root, `docs-${kind}-`));
  const directory = basename(absolute);
  const template = await fs.readFile(
    join(source, 'nuget-consumer/templates/Consumer.csproj.txt'),
    'utf8',
  );
  await fs.writeFile(
    join(absolute, 'Consumer.csproj'),
    selectedRecipeProject(template, {
      id: baseline.identity.id,
      version: baseline.identity.version,
    }),
  );
  const variantHash = async (file) =>
    hashFile(await safeFile(baseline.root, `${directory}/${file}`));
  const projectHash = await variantHash('Consumer.csproj');
  const declared = variants.map(({ program, ...identity }) => ({
    ...identity,
    sourceSha256: createHash('sha256').update(program).digest('hex'),
  }));
  await fs.writeFile(
    join(absolute, 'declared-programs.json'),
    JSON.stringify(declared, null, 2),
    { flag: 'wx' },
  );
  const declarationHash = await variantHash('declared-programs.json');
  const command = async (args, name) =>
    run(
      'dotnet',
      args,
      baseline.root,
      baseline.environment,
      join(baseline.root, `logs/docs-${kind}-${name}.log`),
    );
  await fs.writeFile(join(absolute, 'Program.cs'), variants[0].program);
  await command(
    [
      'restore',
      `${directory}/Consumer.csproj`,
      '--configfile',
      'NuGet.Config',
      '--use-lock-file',
      '--no-http-cache',
    ],
    'restore',
  );
  await command(
    [
      'restore',
      `${directory}/Consumer.csproj`,
      '--configfile',
      'NuGet.Config',
      '--locked-mode',
      '--no-http-cache',
    ],
    'locked',
  );
  const lockHash = await variantHash('packages.lock.json');
  const json = async (file) =>
    JSON.parse(await fs.readFile(join(absolute, file), 'utf8'));
  for (const [index, variant] of variants.entries()) {
    console.log(
      `Compiling ${kind} ${index + 1}/${variants.length}: ${JSON.stringify(declared[index])}`,
    );
    await fs.writeFile(join(absolute, 'Program.cs'), variant.program);
    assert.equal(
      await variantHash('Program.cs'),
      declared[index].sourceSha256,
      'Declared variant source differs',
    );
    assert.equal(await hashFile(metadata), pointerHash, 'Pointer changed');
    await verifyConsumer(pointer);
    // MSBuild reports items after executing the requested target. Rebuild
    // performs a full compilation without an implicit restore.
    const output = await command(
      [
        'msbuild',
        `${directory}/Consumer.csproj`,
        '-t:Rebuild',
        '-p:Configuration=Release',
        '-getItem:Compile,ProjectReference,Reference,ReferencePath,PackageReference',
        '-getProperty:NETCoreSdkVersion,MSBuildAllProjects,RestoreFallbackFolders,RestoreAdditionalProjectSources,RestoreAdditionalProjectFallbackFolders,RestoreSources',
      ],
      `${index}-build-evaluation`,
    );
    const evaluation = JSON.parse(output.slice(output.indexOf('{')));
    await command(
      [
        'msbuild',
        `${directory}/Consumer.csproj`,
        '-p:Configuration=Release',
        `-preprocess:${absolute}/evaluated.xml`,
      ],
      `${index}-preprocess`,
    );
    evaluation.Imports = [
      ...(await fs.readFile(join(absolute, 'evaluated.xml'), 'utf8')).matchAll(
        /^\s*(\/[^\r\n]+\.(?:props|targets))\s*$/gm,
      ),
    ].map((match) => match[1].trim());
    for (const items of [
      evaluation.Items.Compile,
      evaluation.Items.Reference,
      evaluation.Items.ReferencePath,
      evaluation.Items.ProjectReference,
    ])
      for (const item of items)
        for (const key of ['FullPath', 'HintPath', 'Identity'])
          if (item[key] && isAbsolute(item[key]))
            item[key] = await fs.realpath(item[key]);
    for (const item of evaluation.Items.Compile)
      item.DefiningProjectFullPath = await fs.realpath(
        item.DefiningProjectFullPath,
      );
    evaluation.Properties.MSBuildAllProjects = (
      await Promise.all(
        evaluation.Properties.MSBuildAllProjects.split(';')
          .filter(Boolean)
          .map((file) => fs.realpath(file)),
      )
    ).join(';');
    evaluation.Imports = await Promise.all(
      evaluation.Imports.map((file) => fs.realpath(file)),
    );
    validateEvaluation(
      evaluation,
      baseline.root,
      baseline.repository,
      baseline.sdkRoot,
      {
        directory,
        compile: recipeCompilePaths(
          evaluation.Items.Compile,
          absolute,
          baseline.sdkRoot,
          evaluation.Properties.NETCoreSdkVersion,
        ),
      },
    );
    assert.deepEqual(
      evaluation.Items.PackageReference.map((item) => [
        item.Identity,
        item.Version,
      ]),
      [[baseline.identity.id, `[${baseline.identity.version}]`]],
    );
    validateAssets(
      await json('obj/project.assets.json'),
      baseline.root,
      baseline.identity,
      baseline.closure,
      baseline.sha512,
      directory,
    );
    validateLock(
      await json('packages.lock.json'),
      baseline.identity,
      baseline.closure,
      baseline.sha512,
    );
    validateDeps(
      await json('bin/Release/net10.0/Consumer.deps.json'),
      baseline.identity,
      baseline.closure,
    );
    await validateImplementation(
      await fs.readFile(baseline.loaded.location),
      join(absolute, 'bin/Release/net10.0/Hashbrown.AspNetCore.dll'),
    );
    assert.equal(
      await variantHash('Program.cs'),
      declared[index].sourceSha256,
      'Source changed during compile',
    );
    assert.equal(
      await variantHash('Consumer.csproj'),
      projectHash,
      'Project changed',
    );
    assert.equal(
      await variantHash('packages.lock.json'),
      lockHash,
      'Lock changed',
    );
    assert.equal(
      await variantHash('declared-programs.json'),
      declarationHash,
      'Declarations changed',
    );
    assert.equal(await hashFile(metadata), pointerHash, 'Pointer changed');
    await verifyConsumer(pointer);
    await fs.writeFile(
      join(absolute, `qualified-${index}.json`),
      JSON.stringify(
        {
          ...declared[index],
          candidateSha256: baseline.sha256,
          assemblySha256: await hashFile(
            join(absolute, 'bin/Release/net10.0/Consumer.dll'),
          ),
          evaluation,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    );
  }
  await qualifyConsumer(metadata, runDocsSmoke);
  assert.equal(await hashFile(metadata), pointerHash, 'Pointer changed');
  console.log(`Qualified ${variants.length} exact ${kind} package programs`);
}
