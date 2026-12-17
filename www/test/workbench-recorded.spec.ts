import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { recordedResult } from '../examples/quickstart/runtime/workbench-recorded';
import { isRecordedSession } from '../examples/quickstart/runtime/workbench-guided-lessons';

function events(lesson: string) {
  return (
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../public/video/docs/canonical-workbench-' +
            lesson +
            '-react-capture.json',
        ),
        'utf8',
      ),
    ) as WorkbenchCapture
  ).events;
}

test('only live conversations mount side-effecting clients', () => {
  const search = '?lesson=server-threads';

  expect(isRecordedSession(search, '1')).toBe(true);
  expect(isRecordedSession(search + '&embed=replay', '1')).toBe(true);
  expect(isRecordedSession(search + '&embed=live', '1')).toBe(false);
  expect(isRecordedSession(search + '&mode=live', '2')).toBe(false);
  expect(isRecordedSession(search + '&mode=debug', '1')).toBe(false);
});

test('recovery shows the actual receipt without leaking interrupt metadata', () => {
  const frames = events('production-recovery');

  const results = frames.map((frame) =>
    recordedResult('production-recovery', frame),
  );

  expect(results.at(-1)?.plan?.title).toBe('Record a Hashbrown demo');
  expect(JSON.stringify(results)).not.toContain('grant');
});

test('runtime output stays data and never becomes assistant chat', () => {
  const frames = events('javascript-runtime');

  const last = recordedResult('javascript-runtime', frames.at(-1));

  expect(last?.code).toContain('totalMinutes');
  expect(last?.text).toBeUndefined();
});

test('readback keeps the component during parsing and only the player label at completion', () => {
  const reading = events('ui-chatbot').filter(
    (frame) => frame.uiComponent === 'PlanReading',
  );

  const parsing = recordedResult('ui-chatbot', reading[0]);
  const complete = recordedResult('ui-chatbot', reading.at(-1));

  expect(parsing?.facts).toContainEqual({
    label: 'Component',
    value: 'PlanReading',
  });
  expect(complete?.facts).toEqual([]);
  expect(complete?.plan?.steps).toHaveLength(2);
});

test('the natural form shows the reviewed draft and keeps the committed revision visible', () => {
  const frames = events('natural-forms');

  const last = recordedResult('natural-forms', frames.at(-1));

  expect(last?.plan?.steps).toEqual(
    frames.at(-1)?.history?.authoring?.reviewed?.steps,
  );
  expect(last?.facts.some((f) => f.value.includes('2'))).toBe(true);
});
