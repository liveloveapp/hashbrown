import { readDoc } from '../src/lib/content';
import { expect, test, vi } from 'vitest';
import { s } from '@hashbrownai/core';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import {
  customSchemaFrames,
  pickup,
} from '../examples/quickstart/runtime/workbench-custom-schema';
import { isWorkbenchReleaseResult } from '../examples/quickstart/runtime/workbench-release-result';
import { createScriptedRun } from '../examples/quickstart/runtime/workbench-scripted-run';

test('pickup compares instants across offsets and reports a zero-length window on end', async () => {
  const json = {
    instructions: 'Porch',
    start: '2026-12-18T09:00:00-08:00',
    end: '2026-12-18T17:00:00Z',
  };

  const invalid = await s.parseAsync(pickup, json);
  const valid = await s.parseAsync(pickup, {
    ...json,
    end: '2026-12-18T19:00:00Z',
  });

  expect(invalid).toMatchObject({
    success: false,
    issues: [{ path: ['end'] }],
  });
  expect(valid).toMatchObject({
    success: true,
    value: { start: new Date(json.start) },
  });
});

test('the pickup script retains the original offset and the rejected retry alongside the validated date', async () => {
  const frames = customSchemaFrames();

  const results = [];
  for await (const frame of frames) results.push(frame);

  expect(results.every(isWorkbenchReleaseResult)).toBe(true);
  expect(results.map((item) => item.stage)).toEqual([
    'schema',
    'parse',
    'transform',
    'validate',
  ]);
  expect(results.at(-1)).toMatchObject({
    start: '2026-12-18T09:00:00-08:00',
    utc: '2026-12-18T17:00:00.000Z',
    issue: 'Choose an end time after the start time.',
  });
  expect(
    isWorkbenchReleaseResult({ ...results[0], utc: results.at(-1)?.utc }),
  ).toBe(false);
});

test('stopping during an async pickup check prevents a late frame from entering the next run', async () => {
  vi.useFakeTimers();
  try {
    const store = createWorkbenchStore('text', { scripted: true });
    const run = createScriptedRun(store, 'custom-schema', customSchemaFrames);

    run.send();
    run.stop();
    const stopped = store.getSnapshot();
    run.send();
    await vi.runAllTimersAsync();

    expect(stopped.status).toBe('cancelled');
    expect(store.getSnapshot().status).toBe('complete');
    expect(
      store.getSnapshot().events.filter((e) => e.kind === 'parsed'),
    ).toHaveLength(4);
  } finally {
    vi.useRealTimers();
  }
});

for (const sdk of ['angular', 'react'] as const) {
  test(`${sdk} links the custom pickup check from the schema guide`, () => {
    const link = `https://workbench.hashbrown.dev/${sdk}.html?lesson=custom-schema`;

    const page = readDoc(sdk, ['concept', 'schema']);

    expect(page?.body).toContain(link);
  });
}
