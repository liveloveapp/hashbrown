# Browser bundles

Run `npx nx e2e angular` to build the three browser packages, check a clean
consumer and measure default and optimized browser entries. The tests use
esbuild with production Angular linking, minification, ESM splitting and
external framework imports. Initial gzip size includes statically imported
chunks. The lazy JavaScript runtime has its own budget.

## Plain chat and Prose

Import `useChat` or `chatResource` directly. A production Angular application
links the partial declarations before tree-shaking. Measuring the unlinked
library can count Prose even when no renderer is used. The tests inspect the
esbuild input graph to catch accidental Markdown parser inclusion in plain chat.

## Optional esbuild optimization

AG-UI 1.0.5 imports the named `z` object from `zod/v4`. With esbuild 0.28.2
this retains all locale modules. If you own the esbuild configuration, copy
[the example plugin](../scripts/ag-ui-esbuild.mjs) into your build directory
and add it to the application's browser build.

```js
import { build } from 'esbuild';
import { agUiTreeShaking } from './ag-ui-esbuild.mjs';

await build({
  entryPoints: ['src/main.tsx'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  plugins: [agUiTreeShaking],
});
```

The plugin changes the two AG-UI ESM imports to namespace imports during
bundling. This lets esbuild follow each property access. It leaves application
imports, locale configuration and the installed files alone. Recheck the
optimization when upgrading AG-UI, Zod or esbuild. The SDK does not enable it
automatically. Other bundlers may already eliminate unused locales.
