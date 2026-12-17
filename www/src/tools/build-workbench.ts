import { workbenchMediaName } from '../components/workbench/workbench-media';
import { guidedLessons } from '../../examples/quickstart/runtime/workbench-guided-lessons';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AngularIcon, ReactIcon } from '../components/menus/icons';
import linker from '@angular/compiler-cli/linker/babel';
import { needsLinking } from '@angular/compiler-cli/linker';
import { createRequire } from 'node:module';
import { externalizeQuickJsWasm } from './workbench-wasm';
import { workbenchFavicon } from './workbench-favicon';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import {
  highlightWorkbenchSource,
  splitWorkbenchSource,
} from '../lib/workbench-source-files';
import { build as bundle } from 'esbuild';

// Resolve the compiler's own Babel version. Other workspace tools use Babel 7.
const compilerRequire = createRequire(
  import.meta.resolve('@angular/compiler-cli/linker/babel'),
);
const { transformSync }: typeof import('@babel/core') =
  compilerRequire('@babel/core');

const work = resolve('dist/docs-workbench');
const compiled = resolve('dist/docs-quickstart/compiled');
mkdirSync(work, { recursive: true });
mkdirSync(resolve(work, 'public/fonts'), { recursive: true });
for (const name of [
  'HankenGrotesk-Regular.ttf',
  'HankenGrotesk-SemiBold.ttf',
  'JetBrainsMono-Regular.ttf',
  'OFL.txt',
]) {
  cpSync(
    resolve('www/src/lib/og/fonts', name),
    resolve(work, 'public/fonts', name),
  );
}
cpSync(
  resolve('www/public/image/logo/brand-mark.svg'),
  resolve(work, 'public/hashbrown.svg'),
);
writeFileSync(
  resolve(work, 'public/favicon.ico'),
  workbenchFavicon(readFileSync(resolve('www/public/image/logo/favicon.png'))),
);
const sourceAssets = new Map<string, string>();
mkdirSync(resolve(work, 'public/captures'), { recursive: true });
for (const framework of ['react', 'angular'] as const) {
  const logo = framework === 'react' ? ReactIcon : AngularIcon;
  writeFileSync(
    resolve(work, 'public', framework + '.svg'),
    renderToStaticMarkup(createElement(logo, { fill: '#774625' })),
  );
  for (const lesson of guidedLessons) {
    const id = lesson + '-' + framework;
    const { index, assets } = splitWorkbenchSource(
      await highlightWorkbenchSource(lesson, framework),
    );
    sourceAssets.set(id, JSON.stringify(index));
    for (const [hash, html] of assets)
      sourceAssets.set('files/' + hash, JSON.stringify({ html }));
    cpSync(
      resolve(
        'www/public/video/docs/canonical-workbench-' +
          workbenchMediaName(lesson) +
          '-' +
          framework +
          '-capture.json',
      ),
      resolve(work, 'public/captures/' + id + '.json'),
    );
  }
  const entry =
    framework === 'react'
      ? `import React from 'react';import {createRoot} from 'react-dom/client';import {HashbrownProvider} from '@hashbrownai/react';import {Workbench} from ${JSON.stringify(resolve(compiled, 'react/src/Workbench.js'))};createRoot(document.getElementById('root')).render(React.createElement(HashbrownProvider,{url:'/api/workbench/chat',telemetry:false},React.createElement(Workbench)));`
      : `import{bootstrapApplication}from'@angular/platform-browser';import{provideZonelessChangeDetection}from'@angular/core';import{provideHashbrown}from'@hashbrownai/angular';import{Workbench}from${JSON.stringify(resolve(compiled, 'angular/src/app/workbench.js'))};bootstrapApplication(Workbench,{providers:[provideZonelessChangeDetection(),provideHashbrown({baseUrl:'/api/workbench/chat',telemetry:false})]}).catch(console.error);`;
  writeFileSync(
    resolve(work, `${framework}-entry.js`),
    `import ${JSON.stringify(resolve('www/examples/quickstart/runtime/workbench.css'))};${entry}`,
  );
  writeFileSync(
    resolve(work, `${framework}.html`),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hashbrown workbench · ${framework}</title><style>@font-face{font-family:'Hanken Grotesk';src:url('/fonts/HankenGrotesk-Regular.ttf')}@font-face{font-family:'Hanken Grotesk';font-weight:600;src:url('/fonts/HankenGrotesk-SemiBold.ttf')}@font-face{font-family:'JetBrains Mono';src:url('/fonts/JetBrainsMono-Regular.ttf')}body{margin:0}</style></head><body><div id="root"></div><app-workbench></app-workbench><script type="module" src="/${framework}-entry.js"></script></body></html>`,
  );
}
// The generic URL reads the shared preference before loading either framework.
// Explicit /react.html and /angular.html links bypass this entry entirely.
writeFileSync(
  resolve(work, 'index.html'),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hashbrown workbench</title></head><body><script type="module" src="/entry.js"></script><noscript>Enable JavaScript to run the workbench.</noscript></body></html>`,
);
writeFileSync(
  resolve(work, 'entry.js'),
  `import { workbenchEntry } from ${JSON.stringify(resolve('www/examples/quickstart/runtime/workbench-sdk.ts'))};location.replace(workbenchEntry(location));`,
);
await build({
  configFile: false,
  define: { ngDevMode: 'false', ngJitMode: 'false' },
  plugins: [
    {
      name: 'workbench-runtime',
      enforce: 'pre',
      transform: {
        filter: { id: /(?:@angular|packages\/angular|@jitl)\/.*\.m?js$/ },
        handler(code, id) {
          if (
            id.includes(
              '/@jitl/quickjs-singlefile-browser-release-asyncify/dist/emscripten-module.browser-',
            )
          ) {
            return externalizeQuickJsWasm(code, (source) =>
              this.emitFile({ type: 'asset', name: 'quickjs.wasm', source }),
            );
          }
          // The lessons are AOT compiled by ngc. Link partially compiled libraries
          // here too, so a learner's browser never needs the Angular compiler.
          if (!id.endsWith('.mjs') || !needsLinking(id, code)) return;
          const result = transformSync(code, {
            filename: id,
            configFile: false,
            babelrc: false,
            plugins: [linker],
          });
          return result?.code;
        },
      },
    },
  ],
  root: work,
  publicDir: resolve(work, 'public'),
  resolve: {
    alias: Object.fromEntries(
      ['core', 'react', 'angular'].map((pkg) => [
        `@hashbrownai/${pkg}`,
        resolve(`dist/packages/${pkg}`),
      ]),
    ),
  },
  build: {
    outDir: resolve(work, 'browser'),
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'react-runtime',
              test: /node_modules\/(?:react|react-dom|scheduler)\//,
            },
            {
              name: 'workbench',
              test: /dist\/docs-quickstart\/compiled\/runtime\//,
            },
          ],
        },
      },
      input: ['index', 'react', 'angular'].map((name) =>
        resolve(work, `${name}.html`),
      ),
    },
  },
});
// Vite has emptied the output directory, so obsolete file hashes don't ship.
mkdirSync(resolve(work, 'browser/source/files'), { recursive: true });
for (const [name, data] of sourceAssets) {
  writeFileSync(resolve(work, 'browser/source', name + '.json'), data);
}
await bundle({
  entryPoints: {
    'verify-workbench': 'www/src/tools/verify-workbench.ts',
    'workbench-server': 'www/examples/quickstart/server/workbench-server.ts',
  },
  outdir: resolve(work, 'node'),
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  target: 'node22',
  alias: {
    '@hashbrownai/core': resolve('packages/core/src/index.ts'),
    '@hashbrownai/typesafe': resolve('packages/typesafe/src/index.ts'),
    '@hashbrownai/openai': resolve('packages/openai/src/index.ts'),
    '#development-install': resolve(
      'packages/core/src/growth/development-install.default.ts',
    ),
  },
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
