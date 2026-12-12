const { withNx } = require('@nx/rollup/with-nx');
const configure = require('./package-output.config.cjs');

module.exports = configure(
  withNx({
    main: 'packages/core/src/index.ts',
    tsConfig: 'packages/core/tsconfig.lib.json',
    outputPath: 'dist/packages/core',
    format: ['esm', 'cjs'],
    outputFileName: 'index',
    sourceMap: true,
    assets: [
      {
        input: 'packages/core',
        glob: 'LICENSE',
        output: '.',
      },
      {
        input: 'packages/core',
        glob: 'README.md',
        output: '.',
      },
    ],
    external: ['#development-install'],
    buildLibsFromSource: false,
  }),
);
