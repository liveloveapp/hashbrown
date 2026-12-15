import { resolve } from 'node:path';
import * as ts from 'typescript';

test('built declarations support strict Node16 consumers', () => {
  const entrypoint = resolve(
    __dirname,
    '../../../dist/packages/google/src/index.d.ts',
  );
  const program = ts.createProgram([entrypoint], {
    module: ts.ModuleKind.Node16,
    moduleResolution: ts.ModuleResolutionKind.Node16,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: false,
    noEmit: true,
    types: [],
    paths: {
      '@hashbrownai/core': [
        resolve(__dirname, '../../../dist/packages/core/src/index.d.ts'),
      ],
    },
  });

  const diagnostics = ts.getPreEmitDiagnostics(program);

  expect(
    ts.formatDiagnostics(diagnostics, {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: () => process.cwd(),
      getNewLine: () => '\n',
    }),
  ).toBe('');
});
