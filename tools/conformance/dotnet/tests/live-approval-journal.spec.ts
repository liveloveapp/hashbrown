import { createDotnetProbeDirectory } from '../harness/dotnet-probe-directory';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { nativeStats } from '../harness/live-browser-fixture';
import { publicChildEnvironment } from '../harness/live-configuration';

const dotnet = process.env['DOTNET_HOST_PATH'] ?? 'dotnet';
const execute = promisify(execFile);
const options = {
  timeout: 150_000,
  env: {
    ...publicChildEnvironment(process.env),
    DOTNET_TEST_POSTGRES: process.env['DOTNET_TEST_POSTGRES'],
  },
};

/** Compile the common probe once per suite. Only its output bytes are shared across cases. */
async function compileProbe(directory: string) {
  const source = await readFile(
    resolve(
      'tools/conformance/dotnet/tests/fixtures/live-approval-journal.cs.txt',
    ),
    'utf8',
  );
  const project = resolve(
    'tools/conformance/dotnet/Hashbrown.Conformance.csproj',
  );

  await writeFile(
    join(directory, 'Probe.csproj'),
    `<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><Nullable>enable</Nullable><ImplicitUsings>enable</ImplicitUsings></PropertyGroup><ItemGroup><ProjectReference Include="${project}" /></ItemGroup></Project>`,
  );
  await writeFile(join(directory, 'Program.cs'), source);

  const output = join(directory, 'bin', 'Debug', 'net10.0');
  await execute(
    dotnet,
    ['build', join(directory, 'Probe.csproj'), '--verbosity', 'quiet'],
    options,
  );
  const files = await readdir(output, { recursive: true, withFileTypes: true });
  return Promise.all(
    files
      .filter((file) => file.isFile())
      .map(async (file) => {
        const path = join(file.parentPath, file.name);
        return { name: relative(output, path), bytes: await readFile(path) };
      }),
  );
}

let probe: ReturnType<typeof compileProbe> | undefined;

for (const fault of [
  'none',
  'saved-receipt',
  'authorized-receipt',
  'public-content',
  'public-name',
  'public-arguments',
])
  test(`public genuine MAF live proof covers real journal, SDK and ${fault}`, async () => {
    const directory = await createDotnetProbeDirectory('hashbrown-live-proof-');
    try {
      probe ??= compileProbe(directory);
      const executable = join(directory, 'run', 'Probe.dll');
      for (const { name, bytes } of await probe) {
        const path = join(directory, 'run', name);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, bytes);
      }
      const result = await execute(dotnet, [executable, fault], options);

      if (fault === 'none') {
        const containers = result.stdout
          .split(/\r?\n/)
          .find((line) => line.startsWith('Native result containers: '));
        const snapshots = result.stdout
          .split(/\r?\n/)
          .filter((line) => line.startsWith('Live web stats: '))
          .map((line) =>
            nativeStats(JSON.parse(line.slice('Live web stats: '.length))),
          );

        expect(snapshots).toHaveLength(3);
        for (const [index, snapshot] of snapshots.entries()) {
          expect(snapshot.wire).toHaveLength(index + 1);
          expect(snapshot.wire).toEqual(
            Array.from({ length: index + 1 }, () => ({
              method: 'POST',
              path: '/v1/responses',
              authentication: 'bearer',
              maxOutputTokens: 384,
              store: false,
              status: 200,
            })),
          );
        }
        expect(containers).toBeDefined();
        process.stdout.write(`${containers}\n`);
      }
      expect(result.stdout).toContain(
        fault === 'none'
          ? 'Live approval real journal and native SDK proof passed; in-memory transport only.'
          : `Live approval negative observation rejected: ${fault}`,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 180_000);
