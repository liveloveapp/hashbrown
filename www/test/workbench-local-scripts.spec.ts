import { expect, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import {
  isSchemaInteropResult,
  schemaInteropFrames,
} from '../examples/quickstart/runtime/workbench-schema-interop';
import {
  exposeMarkdownFrames,
  isExposeMarkdownResult,
} from '../examples/quickstart/runtime/workbench-expose-markdown';
import { createScriptedRun } from '../examples/quickstart/runtime/workbench-scripted-run';
import { resultSteps } from '../examples/quickstart/runtime/workbench-result-steps';

test('the Draft 7 shape is not an ownership check and only the authorized order reaches the lookup', () => {
  const lookup = vi.fn(() => 'Eligible for return');

  const frames = [...schemaInteropFrames(lookup)];

  expect(frames.every(isSchemaInteropResult)).toBe(true);
  expect(frames.map((frame) => frame.orderId)).toEqual([
    '',
    'ORD-',
    'ORD-1041',
    'ORD-1041',
    'ORD-1041',
  ]);
  expect(frames[2].decision).toBe('');
  expect(frames[3].decision).toBe('Eligible for return');
  expect(frames.at(-1)?.blocked).toBe('ORD-1099');
  expect(lookup.mock.calls).toEqual([['ORD-1041']]);
  expect(
    isSchemaInteropResult({ ...frames[1], decision: 'Eligible for return' }),
  ).toBe(false);
});

test('the Markdown prop streams a marker before its definition and stops the caret on completion', () => {
  const frames = [...exposeMarkdownFrames()];

  expect(frames.every(isExposeMarkdownResult)).toBe(true);
  expect(frames[1].children.partialValue).toContain('30 days');
  expect(frames[2].children.partialValue).toContain('[^policy]');
  expect(frames[2].children.partialValue).not.toContain('[^policy]:');
  expect(frames.at(-1)?.children).toMatchObject({
    complete: true,
    value: expect.stringContaining('[^policy]:'),
  });
  expect(
    isExposeMarkdownResult({
      ...frames[1],
      children: { complete: false, partialValue: 42 },
    }),
  ).toBe(false);
});

for (const [lesson, script, focuses] of [
  [
    'schema-interop',
    schemaInteropFrames,
    ['schema', 'parse', 'validate', 'handler', 'policy', 'render'],
  ],
  [
    'expose-markdown',
    exposeMarkdownFrames,
    ['component', 'parse', 'marker', 'definition', 'render'],
  ],
] as const) {
  test(
    lesson + ' stops, resets, and runs again without leaking earlier snapshots',
    () => {
      vi.useFakeTimers();
      try {
        const store = createWorkbenchStore('text', { scripted: true });
        const run = createScriptedRun(store, lesson, script);

        run.send();
        vi.advanceTimersByTime(500);
        run.stop();
        vi.runAllTimers();
        const stopped = store.getSnapshot();
        run.send();
        vi.runAllTimers();
        const finished = store.getSnapshot();
        const steps = resultSteps(finished.events, 2, lesson, 'React');
        run.reset();
        run.send();
        vi.runAllTimers();

        expect(stopped.status).toBe('cancelled');
        expect(finished.status).toBe('complete');
        expect(steps.map((step) => step.focus)).toEqual(focuses);
        expect(store.getSnapshot().frame?.release?.kind).toBe(lesson);
      } finally {
        vi.useRealTimers();
      }
    },
  );
}
