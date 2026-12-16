import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import {
  resultSteps,
  resultTurns,
} from '../examples/quickstart/runtime/workbench-result-steps';
import { workbenchLessons } from '../examples/quickstart/runtime/workbench-lessons';
import { workbenchMediaId } from '../src/components/workbench/workbench-lessons';
import { workbenchExcerpts } from '../src/lib/workbench-source-excerpts';
import { expect, test } from 'vitest';
import {
  isSourceFocus,
  type SourceFocus,
} from '../examples/quickstart/runtime/workbench-source-focus';
import {
  highlightWorkbenchSource,
  splitWorkbenchSource,
  WORKBENCH_LESSON_FILES,
} from '../src/lib/workbench-source-files';

test('the source protocol accepts only the teaching points shared by the lessons', () => {
  const keys =
    'owner allow ready dismiss manual stepsCard reading compete conflict draft review prompt request response call handler continuation component schema plan parse render cancel error state choose save restore edit approve resume prepare execute validate progress policy transform decision suggest accept'.split(
      ' ',
    );

  const rejected = keys.filter((key) => !isSourceFocus(key));

  expect(rejected).toEqual([]);
  expect(isSourceFocus('other')).toBe(false);
});

for (const sdk of ['react', 'angular'] as const) {
  test(
    sdk + ' teaching excerpts carry actual SDK, runtime and server lines',
    async () => {
      const examples = [
        ['tool-grouping', 'handler', 'groupServerToolCalls'],
        ['tool-grouping', 'response', 'Order service timed out'],
        ['tool-grouping', 'render', 'row.error'],
        ['subagents', 'request', 'EventType.SUBAGENT_STARTED'],
        [
          'subagents',
          'progress',
          sdk === 'react' ? 'chat.subagents' : 'chat.subagents()',
        ],
        ['subagents', 'handler', 'message.subagentRunId'],
        ['subagents', 'ready', 'EventType.SUBAGENT_FINISHED'],
        ['subagents', 'render', 'run.subagentRunId'],
        ['subagents', 'render', 'run.reply'],
        ['conversation-recovery', 'restore', 'chat.restoreConversation'],
        ['conversation-recovery', 'validate', 'call.arguments.orderId'],
        ['conversation-recovery', 'resume', 'chat.resumeConversationRecovery'],
        ['conversation-recovery', 'render', 'labelId'],
        [
          'http-retries',
          'request',
          sdk === 'react' ? 'transport,' : 'transport: this.transport',
        ],
        ['http-retries', 'response', 'Retry-After'],
        ['http-retries', 'policy', 'shouldRetry'],
        ['http-retries', 'ready', 'RUN_STARTED'],
        ['http-retries', 'render', 'reply'],
        ['first-plan', 'component', 'SummaryCard'],
        ['conversation', 'request', 'chat'],
        ['production-recovery', 'resume', 'resume'],
        ['production-recovery', 'handler', 'default: acceptPlan'],
        ['production-recovery', 'accept', 'application: recovery.application'],
      ] as const;

      for (const [lesson, key, expected] of examples) {
        const source = await highlightWorkbenchSource(lesson, sdk);
        const { index } = splitWorkbenchSource(source);

        const file = index.files.find((file) => file.ranges?.[key]);
        const range = file?.ranges?.[key];
        expect(range?.excerpt, lesson + ' ' + key).toBeDefined();
        if (!range || !file) continue;
        const excerpts = file.excerpts ?? index.excerpts;
        expect(excerpts).toContain('data-line="' + range.start + '"');
        expect(excerpts).toContain('data-line="' + range.end + '"');
        const lines = source.files[index.files.indexOf(file)].html.split('\n');
        expect(
          lines
            .slice(range.start - 1, range.end)
            .join('\n')
            .replace(/<[^>]*>/g, '')
            .toLowerCase(),
        ).toContain(expected.toLowerCase());
      }
    },
    30_000,
  );
}

const readExample = (path: string) =>
  readFileSync(
    join(import.meta.dirname, '../examples/quickstart', path),
    'utf8',
  );

for (const { id: lesson } of workbenchLessons) {
  test(
    lesson +
      ' resolves every captured step in both SDKs to one bounded source excerpt',
    () => {
      for (const sdk of ['react', 'angular'] as const) {
        const path = join(
          import.meta.dirname,
          '../public/video/docs',
          workbenchMediaId(lesson, sdk) + '-capture.json',
        );
        const { events } = JSON.parse(
          readFileSync(path, 'utf8'),
        ) as WorkbenchCapture;
        const keys = new Set<SourceFocus>(['cancel', 'error']);
        for (const turn of resultTurns(events))
          for (const step of resultSteps(events, turn, lesson, sdk))
            keys.add(step.focus);

        const files = workbenchExcerpts(
          lesson,
          WORKBENCH_LESSON_FILES[lesson][sdk],
          readExample,
        );

        expect(keys.size).toBeGreaterThan(2);
        for (const key of keys) {
          expect(isSourceFocus(key)).toBe(true);
          const ranges = [...files.values()].flatMap((file) => file[key] ?? []);
          expect(ranges, sdk + ' ' + key).toHaveLength(1);
          const [range] = ranges;
          if (!range.excerpt) throw new Error('Missing excerpt for ' + key);
          expect(range.excerpt.start).toBeLessThanOrEqual(range.start);
          expect(range.start).toBeLessThanOrEqual(range.end);
          expect(range.excerpt.end).toBeGreaterThanOrEqual(range.end);
          expect(range.excerpt.end - range.excerpt.start).toBeLessThan(23);
        }
      }
    },
  );
}

test('QuickJS explains a rejected argument with the actual host integer check', () => {
  const files = workbenchExcerpts(
    'javascript-runtime',
    WORKBENCH_LESSON_FILES['javascript-runtime'].react,
    readExample,
  );
  const path = 'runtime/workbench-javascript.ts';

  const range = files.get(path)?.validate;

  expect(
    readExample(path)
      .split('\n')
      .slice((range?.start ?? 1) - 1, range?.end)
      .join('\n'),
  ).toContain("!Number.isSafeInteger(input['revision'])");
  expect(range?.excerpt).toBeDefined();
});
