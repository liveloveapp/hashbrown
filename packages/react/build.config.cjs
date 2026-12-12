const { withNx } = require('@nx/rollup/with-nx');
const configure = require('./package-output.config.cjs');

module.exports = configure(
  withNx({
    main: 'packages/react/src/index.ts',
    tsConfig: 'packages/react/tsconfig.lib.json',
    outputPath: 'dist/packages/react',
    format: ['esm', 'cjs'],
    generateExportsField: false,
    generatePackageJson: false,
    sourceMap: true,
    assets: [
      {
        input: 'packages/react',
        glob: 'package.json',
        output: '.',
      },
      {
        input: 'packages/react',
        glob: 'LICENSE',
        output: '.',
      },
      {
        input: 'packages/react',
        glob: 'README.md',
        output: '.',
      },
    ],
    buildLibsFromSource: false,
  }),
);
