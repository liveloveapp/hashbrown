import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const cli = join(import.meta.dirname, 'cli', 'vercel.mjs');
const env = { PATH: process.env.PATH, VERCEL_TELEMETRY_DISABLED: '1', CI: '1' };

test('the local launcher uses the pinned native CLI for this platform', async () => {
  const { version } = JSON.parse(
    await readFile(new URL('./cli/package.json', import.meta.url), 'utf8'),
  );

  const { stdout } = await execute(process.execPath, [cli, '--version'], {
    env,
  });

  assert.equal(stdout.trim(), version);
});

test('the native CLI archives prebuilt output without deploying or using real credentials', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hashbrown-archive-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, 'project');
  const output = join(cwd, '.vercel', 'output');
  const project = {
    id: 'prj_fixture',
    accountId: 'team_fixture',
    name: 'fixture',
  };
  await mkdir(join(output, 'static'), { recursive: true });
  await writeFile(join(output, 'config.json'), JSON.stringify({ version: 3 }));
  await writeFile(join(output, 'static', 'index.html'), 'test');
  await writeFile(
    join(cwd, '.vercel', 'project.json'),
    JSON.stringify({
      projectId: project.id,
      orgId: project.accountId,
      projectName: project.name,
    }),
  );
  const responses = new Map([
    [
      '/v2/user',
      {
        user: { id: 'fixture', username: 'example', email: 'test@example.com' },
      },
    ],
    [
      '/teams/team_fixture',
      {
        id: project.accountId,
        slug: 'example',
        name: 'example',
        membership: { role: 'OWNER' },
      },
    ],
    ['/v9/projects/prj_fixture', project],
  ]);
  const server = createServer((req, res) => {
    const body = req.method === 'GET' && responses.get(req.url.split('?')[0]);
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body || {}));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const api = 'http://127.0.0.1:' + server.address().port;

  const { stdout } = await execute(
    process.execPath,
    [
      cli,
      'deploy',
      '--prebuilt',
      '--archive=tgz',
      '--dry',
      '--yes',
      '--api',
      api,
      '--token',
      'localfixture',
    ],
    {
      cwd,
      env: { ...env, HOME: root, USERPROFILE: root },
      timeout: 30000,
    },
  );
  const report = JSON.parse(stdout);

  assert.equal(report.fileCount, 1);
  assert.equal(report.largestFiles[0].path, '.vercel/source.tgz.part1');
  assert.ok(report.largestFiles[0].size > 0);
});

test('the deployment CLI does not install the incompatible tar consumers', async () => {
  const lock = JSON.parse(
    await readFile(new URL('../../package-lock.json', import.meta.url), 'utf8'),
  );

  const legacy = Object.keys(lock.packages).filter((key) =>
    /node_modules\/(?:@vercel\/(?:container|fun|cli-support)|@mapbox\/node-pre-gyp)$/.test(
      key,
    ),
  );

  assert.deepEqual(legacy, []);
});
