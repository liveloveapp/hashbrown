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

## Skillet development measurements on December 16, 2026

These numbers compare 0.9.0 with local development builds for 0.10.0. Each row is a separate, minified ESM browser bundle, in gzip bytes. We used the same esbuild settings for each pair, with React and React DOM external and splitting off. The first two entries use the [renderer fixtures](../packages/react/e2e/bundle-size.e2e.spec.ts). The other entries re-export one symbol. These standalone measurements differ from the split initial chunks in the budget tests.

| React entry               |   0.9.0 | Development | Change |
| ------------------------- | ------: | ----------: | -----: |
| UI renderer               |  13,266 |      15,189 | +1,923 |
| UI renderer with Markdown |  29,365 |      31,393 | +2,028 |
| `ProseRenderer`           |  23,792 |      16,337 | −7,455 |
| `useChat`                 | 172,967 |     174,215 | +1,248 |
| `useStructuredChat`       | 173,069 |     179,539 | +6,470 |

Building a fallback schema when a decision hook needs it lets bundlers omit Skillet from a standalone Prose renderer. The [budget test](../scripts/browser-budgets.spec.mjs) checks the input graph. The two UI renderer fixtures have 171 and 351 gzip bytes left under their existing limits. Watch these entries when adding shared schema logic.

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
