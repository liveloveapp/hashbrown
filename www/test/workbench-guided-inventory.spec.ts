import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  hostedWorkbenchLessons,
  workbenchLessons,
} from '../examples/quickstart/runtime/workbench-lessons';

test('every browser-scripted lesson has recording provenance and contributor guidance', () => {
  const scripted = hostedWorkbenchLessons.filter(
    (lesson) => lesson.protocol === 'scripted',
  );
  const documents = [
    '../examples/quickstart/GUIDED-LESSONS.md',
    '../examples/quickstart/README.md',
    '../../docs/docs-media-inventory.md',
    '../public/video/docs/README.md',
  ];

  const contents = documents.map((path) =>
    readFileSync(join(import.meta.dirname, path), 'utf8'),
  );

  for (const lesson of scripted)
    contents.forEach((text, index) =>
      expect(text, documents[index]).toContain(lesson.id),
    );
  expect(contents[0]).toContain(`${workbenchLessons.length} lessons`);
  expect(contents[1]).toContain(`${hostedWorkbenchLessons.length} lessons`);
  expect(contents[2]).toContain(
    `${hostedWorkbenchLessons.length * 2} framework paths`,
  );
});

test('the cached Workbench check requires both guided and interactive paths in isolated processes', () => {
  const config = JSON.parse(
    readFileSync(join(import.meta.dirname, '../project.json'), 'utf8'),
  );
  const verify = 'node dist/docs-workbench/node/verify-workbench.mjs';

  const { options } = config.targets['workbench-check'];

  expect(options.parallel).toBe(true);
  expect(options.commands).toEqual([
    verify + ' --guided-only',
    verify + ' --fixtures-only --framework=react',
    verify + ' --fixtures-only --framework=angular',
  ]);
  expect(options.env).toMatchObject({
    WORKBENCH_LIVE: '0',
    WORKBENCH_RECORD: '0',
    WORKBENCH_LESSONS: '',
  });
});
