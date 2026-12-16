import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { workbenchExcerpts } from '../src/lib/workbench-source-excerpts';
import { WORKBENCH_LESSON_FILES } from '../src/lib/workbench-source-files';

const source = (file: string) =>
  readFileSync(
    resolve(import.meta.dirname, '../examples/quickstart', file),
    'utf8',
  );

for (const sdk of ['angular', 'react'] as const) {
  test(
    sdk +
      ' shows actual schema import, ownership refinement, and application-owned Markdown behavior',
    () => {
      const cases = [
        ['schema-interop', 'schema', 's.fromJsonSchema'],
        ['schema-interop', 'validate', 'lookup.validate'],
        ['schema-interop', 'handler', 'order.safeParse'],
        ['schema-interop', 'policy', 'handleOrder(other'],
        ['expose-markdown', 'component', 'exposeMarkdown('],
        ['expose-markdown', 'parse', 's.fromJsonAst'],
        ['expose-markdown', 'definition', '[^policy]:'],
        [
          'expose-markdown',
          'render',
          'result' + (sdk === 'angular' ? '()' : '') + '.children',
        ],
      ] as const;

      for (const [lesson, focus, code] of cases) {
        const ranges = workbenchExcerpts(
          lesson,
          WORKBENCH_LESSON_FILES[lesson][sdk],
          source,
        );
        const lines = [...ranges].flatMap(([path, locations]) => {
          const range = locations[focus];
          return range
            ? source(path)
                .split('\n')
                .slice(range.start - 1, range.end)
            : [];
        });

        expect(lines.join('\n'), lesson + ' ' + focus).toContain(code);
      }
    },
  );
}
