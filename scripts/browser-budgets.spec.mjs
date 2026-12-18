import { agUiTreeShaking } from './ag-ui-esbuild.mjs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

import { createRequire } from 'node:module';
const compiler = createRequire(import.meta.resolve('@angular/compiler-cli'));
const { transformFileAsync } = compiler('@babel/core');
import linker from '@angular/compiler-cli/linker/babel';

// Production Angular applications link partially compiled libraries before tree-shaking.
const angularLinker = {
  name: 'angular-linker',
  setup(builder) {
    builder.onLoad(
      { filter: /angular\/fesm2022\/.*\.mjs$/ },
      async ({ path }) => {
        const result = await transformFileAsync(path, {
          babelrc: false,
          configFile: false,
          plugins: [[linker, { linkerJitMode: false }]],
        });
        return { contents: result.code, loader: 'js' };
      },
    );
  },
};

const root = resolve('dist/packages');
const alias = Object.fromEntries(
  ['angular', 'react', 'core'].map((name) => [
    '@hashbrownai/' + name,
    resolve(root, name),
  ]),
);

for (const [pkg, symbol, limit, optimized = false] of [
  ['react', 'useChat', 175],
  ['angular', 'chatResource', 180],
  ['react', 'useChat', 110, true],
  ['angular', 'chatResource', 115, true],
  ['react', 'ProseRenderer', 25],
  ['core', 'HttpTransport', 110],
  ['core', 'HttpTransport', 45, true],
  ['core', 'ɵcreateRuntimeImpl', 5],
]) {
  test(
    (optimized ? 'Optimized ' : '') +
      symbol +
      ' stays within its browser budget',
    async () => {
      const contents =
        'export { ' + symbol + ' } from "@hashbrownai/' + pkg + '"';

      const { outputFiles, metafile } = await build({
        stdin: { contents, resolveDir: process.cwd() },
        alias,
        external: ['react', 'react-dom', '@angular/*'],
        plugins: optimized ? [angularLinker, agUiTreeShaking] : [angularLinker],
        define: { ngDevMode: 'false', ngJitMode: 'false' },
        logLevel: 'silent',
        bundle: true,
        splitting: true,
        minify: true,
        write: false,
        metafile: true,
        format: 'esm',
        outdir: 'out',
      });

      const outputs = metafile.outputs;
      const entry = Object.keys(outputs).find(
        (key) => outputs[key].entryPoint === '<stdin>',
      );
      const visited = new Set();
      const size = (key) => {
        if (visited.has(key)) return 0;
        visited.add(key);
        const bytes = gzipSync(
          outputFiles.find((f) => f.path === resolve(key)).contents,
        ).length;
        return (
          bytes +
          outputs[key].imports
            .filter((i) => !i.external && i.kind === 'import-statement')
            .reduce((sum, i) => sum + size(i.path), 0)
        );
      };
      const bytes = size(entry);
      console.log(
        optimized ? 'Optimized' : 'Default',
        symbol,
        bytes,
        'gzip bytes',
      );
      if (symbol === 'ProseRenderer') {
        for (const key of visited)
          assert.ok(
            !Object.entries(outputs[key].inputs).some(
              ([path, input]) =>
                input.bytesInOutput > 0 && path.includes('/core/schema/'),
            ),
            'Rendering Prose should not load the Skillet parser',
          );
      }
      assert.ok(bytes <= limit * 1024, symbol + ' exceeds ' + limit + ' KiB');
      if (symbol === 'chatResource' || symbol === 'useChat') {
        for (const key of visited)
          assert.ok(
            !Object.entries(outputs[key].inputs).some(
              ([p, input]) =>
                input.bytesInOutput > 0 &&
                p.includes('@cacheplane/partial-markdown'),
            ),
            'Plain chat includes Markdown',
          );
      }
      if (symbol === 'ɵcreateRuntimeImpl') {
        const largest = Math.max(
          ...outputFiles.map((file) => gzipSync(file.contents).length),
        );
        assert.ok(
          outputFiles.some((f) => f.text.includes('WebAssembly')),
          'QuickJS runtime must be bundled',
        );
        assert.ok(largest < 420 * 1024, 'QuickJS chunk exceeds 420 KiB');
      }
    },
  );
}

test('optimized schemas keep application-selected Zod locales and reject invalid events', async () => {
  const contents = `
    import { z } from 'zod/v4';
    import { EventSchemas } from '@ag-ui/core/schemas';
    z.config(z.locales.fr());
    export const message=z.string().safeParse(1).error.issues[0].message;
    export const invalid=EventSchemas.safeParse({type:'RUN_STARTED',threadId:1}).success;
    export const valid=EventSchemas.parse({type:'RUN_STARTED',threadId:'a',runId:'b'});
  `;

  const results = await Promise.all(
    [[], [agUiTreeShaking]].map(async (plugins) => {
      const result = await build({
        stdin: { contents, resolveDir: process.cwd() },
        plugins,
        bundle: true,
        write: false,
        format: 'esm',
      });
      const module = await import(
        'data:text/javascript;base64,' +
          Buffer.from(result.outputFiles[0].contents).toString('base64')
      );
      return { ...module };
    }),
  );

  assert.equal(results[0].invalid, false);
  assert.match(results[0].message, /attendu/i);
  assert.deepEqual(results[1], results[0]);
});
