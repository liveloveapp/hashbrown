#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Install only Vercel's native CLI. The JS fallback pulls in multiple
// consumers that still depend on tar 7's streaming and synchronous APIs.
const require = createRequire(import.meta.url);
const { platform, arch } = process;
const musl =
  platform === 'linux' &&
  !process.report.getReport().header.glibcVersionRuntime;
const target = platform + '-' + arch + (musl ? '-musl' : '');
const name = '@vercel/vc-native-' + target;
const executable = platform === 'win32' ? 'vercel.exe' : 'vercel';
const manifest = require('./package.json');

if (!Object.hasOwn(manifest.optionalDependencies, name)) {
  throw new Error('No pinned Vercel CLI for ' + target);
}
const binary = require.resolve(name + '/bin/' + executable);
const result = spawnSync(binary, process.argv.slice(2), { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.signal) process.kill(process.pid, result.signal);
process.exitCode = result.status ?? 1;
