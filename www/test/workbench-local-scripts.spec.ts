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

test('the same pickups and timestamps reach all three schemas in order', async () => {
  const frames = schemaInteropFrames();

  const snapshots = [];
  for await (const frame of frames) snapshots.push(frame);

  expect(snapshots.every(isSchemaInteropResult)).toBe(true);
  expect(snapshots.map((frame) => frame.rows.length)).toEqual([1, 2, 3, 4, 5]);
  expect(
    snapshots
      .at(-1)
      ?.rows.map(({ label, skillet, zod, ark }) => [label, skillet, zod, ark]),
  ).toEqual([
    ['9 to 11 a.m.', '120 min', '120 min', '120 min'],
    ['9 to 9 a.m.', 'Invalid end', 'Invalid end', 'Invalid end'],
    ['Same instant', 'Invalid end', 'Invalid end', 'Invalid end'],
    ['No offset', 'Rejected', 'Rejected', 'Local time'],
    ['.1234Z', 'Rejected', '123 ms', '123 ms'],
  ]);
  expect(
    isSchemaInteropResult({ ...snapshots[0], rows: snapshots.at(-1)?.rows }),
  ).toBe(false);
  expect(
    isSchemaInteropResult({
      ...snapshots[0],
      rows: [{ ...snapshots[0].rows[0], zod: 'Invalid end' }],
    }),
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
    ['schema', 'validate', 'policy', 'parse', 'transform', 'render'],
  ],
  [
    'expose-markdown',
    exposeMarkdownFrames,
    ['component', 'parse', 'marker', 'definition', 'render'],
  ],
] as const) {
  test(
    lesson + ' stops, resets, and runs again without leaking earlier snapshots',
    async () => {
      vi.useFakeTimers();
      try {
        const store = createWorkbenchStore('text', { scripted: true });
        const run = createScriptedRun(store, lesson, script);

        run.send();
        await vi.advanceTimersByTimeAsync(500);
        run.stop();
        await vi.runAllTimersAsync();
        const stopped = store.getSnapshot();
        run.send();
        await vi.runAllTimersAsync();
        const finished = store.getSnapshot();
        const steps = resultSteps(finished.events, 2, lesson, 'React');
        run.reset();
        run.send();
        await vi.runAllTimersAsync();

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
