import { readFile } from 'node:fs/promises';

/**
 * Preserves static Zod member access in AG-UI when bundling with esbuild.
 * Namespace imports expose the same v4 functions as the named z export.
 * Only the two pinned ESM modules are matched. Other Zod clients and the
 * application's own locale selection are left alone.
 */
export const agUiTreeShaking = {
  name: 'ag-ui-tree-shaking',
  setup(builder) {
    builder.onLoad(
      {
        filter:
          /[\\/]@ag-ui[\\/](client|core)[\\/]dist[\\/](index|schemas)\.mjs$/,
      },
      async ({ path }) => {
        const source = await readFile(path, 'utf8');
        const contents = source.replace(
          /import\s*\{\s*z(?:\s+as\s+(\w+))?\s*\}\s*from\s*["']zod\/v4["'];/,
          (_, name = 'z') => 'import * as ' + name + ' from "zod/v4";',
        );
        if (contents === source) return;
        return { contents, loader: 'js' };
      },
    );
  },
};
