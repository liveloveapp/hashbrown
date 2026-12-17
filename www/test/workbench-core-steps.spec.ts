import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import type { WorkbenchFrame } from '../examples/quickstart/runtime/workbench';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { coreSteps } from '../examples/quickstart/runtime/workbench-core-steps';
import type { TurnEvidence } from '../examples/quickstart/runtime/workbench-result-steps';
import { workbenchMediaName } from '../src/components/workbench/workbench-media';
import { teachingExamples } from '../src/lib/workbench-code';

type Lesson = WorkbenchCapture['lesson'];
const lessons = [
  'first-plan',
  'conversation',
  'generative-ui',
  'structured-output',
  'streaming',
  'schemas',
  'system-instructions',
  'request-transformation',
  'debugging',
  'decisions',
  'predictions',
  'ui-selection',
  'ui-kits',
  'ui-chatbot',
] as const;

function capture(lesson: Lesson, sdk: WorkbenchCapture['framework']) {
  const name =
    'canonical-workbench-' +
    workbenchMediaName(lesson) +
    '-' +
    sdk +
    '-capture.json';
  const file = resolve(__dirname, '../public/video/docs', name);
  return JSON.parse(readFileSync(file, 'utf8')) as WorkbenchCapture;
}

function map(
  capture: WorkbenchCapture,
  turn: number,
  events: readonly WorkbenchFrame[] = capture.events,
) {
  const frames = events
    .map((frame, index) => ({ frame, index }))
    .filter(
      ({ frame }) => frame.turn === turn || (turn === 1 && frame.turn === 0),
    );
  const steps: Array<{
    index: number;
    focus: Parameters<TurnEvidence['add']>[1];
    actor: string;
    title: string;
    explanation: string;
    data: unknown;
    summary?: string;
  }> = [];
  const add: TurnEvidence['add'] = (
    item,
    focus,
    actor,
    title,
    explanation,
    _marker,
    detail,
  ) => {
    if (item)
      steps.push({
        index: item.index,
        focus,
        actor,
        title,
        explanation,
        data: detail?.data,
        summary: detail?.summary,
      });
  };
  coreSteps(capture.lesson, {
    frames,
    add,
    framework: capture.framework === 'angular' ? 'Angular' : 'React',
    complete: frames.find(
      ({ frame }) => frame.kind === 'complete' && frame.status === 'complete',
    ),
  });
  return steps;
}

for (const sdk of ['angular', 'react'] as const) {
  test(
    sdk + ' shows the demo denial and recovery action at the failed step only',
    () => {
      const recording = capture('debugging', sdk);
      const response = recording.events.find(
        (event) => event.turn === 1 && event.kind === 'response',
      );

      const denied = map(recording, 1);
      const retry = map(recording, 2);

      expect(denied.at(-1)).toMatchObject({
        focus: 'error',
        explanation: expect.stringContaining(
          'Turn off “Deny requests for this demo”',
        ),
        summary: expect.stringContaining('HTTP 403'),
        data: {
          status: 403,
          source: 'demo-failure',
          requestId: (response?.payload as { requestId: string }).requestId,
        },
      });
      expect(denied.at(-1)?.explanation).toContain('send the prompt again');
      expect(denied.at(-1)?.data).not.toHaveProperty('url');
      expect(denied.at(-1)?.data).not.toHaveProperty('message');
      expect(
        denied.find((step) => step.focus === 'response')?.explanation,
      ).toContain('before');
      expect(retry.some((step) => step.focus === 'error')).toBe(false);
      expect(JSON.stringify(retry)).not.toContain(
        'Deny requests for this demo',
      );
    },
  );

  for (const lesson of lessons) {
    test(
      sdk +
        ' ' +
        lesson +
        ' uses ordered capture frames and separates completion from user actions',
      () => {
        const recording = capture(lesson, sdk);
        const turns = [
          ...new Set(recording.events.map((frame) => frame.turn)),
        ].filter(Boolean);

        const runs = turns.map((turn) => map(recording, turn));

        expect(recording).toMatchObject({ lesson, framework: sdk });
        for (const [index, steps] of runs.entries()) {
          expect(steps.length).toBeGreaterThanOrEqual(3);
          expect(
            steps.every((step, i) => step.index > (steps[i - 1]?.index ?? -1)),
          ).toBe(true);
          expect(
            steps.every((step) => step.data !== undefined && !!step.summary),
          ).toBe(true);
          const turn = turns[index];
          const frames = recording.events.filter(
            (frame) => frame.turn === turn,
          );
          const complete = frames.find((frame) => frame.kind === 'complete');
          const render = steps.find((step) => step.actor === 'Renderer');
          if (complete) {
            expect(render?.actor).toBe('Renderer');
            expect(render?.index).toBe(recording.events.indexOf(complete));
          } else {
            expect(render).toBeUndefined();
          }
          for (const step of steps.filter((step) =>
            ['accept', 'choose', 'manual', 'dismiss'].includes(step.focus),
          )) {
            expect(['accept', 'choose', 'dismiss']).toContain(
              recording.events[step.index].kind,
            );
            expect(step.index).toBeGreaterThan(render?.index ?? Infinity);
          }
          const cut = recording.events.findIndex(
            (frame) =>
              frame.turn === turn &&
              (frame.kind === 'complete' || frame.kind === 'error'),
          );
          const partial = map(recording, turn, recording.events.slice(0, cut));
          expect(partial.some((step) => step.actor === 'Renderer')).toBe(false);
          expect(
            partial.some((step) => ['accept', 'choose'].includes(step.focus)),
          ).toBe(false);
        }
      },
    );
  }

  test(
    sdk +
      ' text chat retains prior exchanges and distinguishes server policy from the original system message',
    () => {
      const conversation = capture('conversation', sdk);
      const instructions = capture('system-instructions', sdk);

      const messages = map(conversation, 2).find(
        (step) => step.focus === 'request',
      )?.data;
      const run = map(instructions, 1);

      expect(messages).toMatchObject([
        { role: 'user' },
        { role: 'assistant' },
        { role: 'user' },
      ]);
      expect(run.find((step) => step.focus === 'request')?.data).toContain(
        'garden',
      );
      expect(run.find((step) => step.focus === 'policy')?.data).toEqual(
        instructions.events.find((frame) => frame.instructions)?.instructions,
      );
    },
  );

  test(
    sdk +
      ' UI lessons select only the named component and preserve explicit acceptance',
    () => {
      const first = capture('first-plan', sdk);
      const ui = capture('generative-ui', sdk);
      const kits = capture('ui-kits', sdk);
      const chatbot = capture('ui-chatbot', sdk);

      const firstRun = map(first, 1);
      const proposal = map(ui, 1);
      const kit = map(kits, 2);
      const reading = map(chatbot, 2);

      expect(
        firstRun.some((step) => ['handler', 'accept'].includes(step.focus)),
      ).toBe(false);
      expect(
        proposal.find((step) => step.focus === 'component')?.title,
      ).toContain('SummaryCard');
      expect(proposal.at(-1)?.data).toMatchObject({ revision: 1 });
      expect(map(kits, 1)[0].data).toEqual(kits.events[0].uiKit);
      for (const recording of [kits, chatbot]) {
        const examples = teachingExamples(recording.lesson, sdk === 'react');
        for (const turn of [1, 2]) {
          const expected =
            turn === 1
              ? 'SummaryCard'
              : recording === kits
                ? 'StepsCard'
                : 'PlanReading';
          const selected = map(recording, turn).find(
            (step) => step.title === 'Selects ' + expected,
          );
          const snippet = selected && examples[selected.focus];
          expect(snippet?.code.split('\n')[snippet.start - 1]).toContain(
            expected,
          );
        }
      }
      expect(kit.at(-1)?.data).toMatchObject({ revision: 2 });
      expect(reading.at(-1)?.focus).toBe('reading');
      expect(kit.some((step) => step.focus === 'stepsCard')).toBe(true);
      expect(reading.at(-1)?.summary).toMatch(/read.only/i);
    },
  );

  test(
    sdk +
      ' structured plans separate the schema, partial title, steps and final result',
    () => {
      const schema = capture('schemas', sdk);
      const streaming = capture('streaming', sdk);
      const structured = capture('structured-output', sdk);

      const previews = map(streaming, 1).filter((step) =>
        ['partialTitle', 'firstStep', 'parse'].includes(step.focus),
      );
      const plain = map(structured, 1);

      expect(
        map(schema, 1).find((step) => step.focus === 'schema')?.data,
      ).toMatchObject({
        properties: { title: { type: 'string' }, steps: { type: 'array' } },
      });
      expect(previews.map((step) => step.focus)).toEqual([
        'partialTitle',
        'firstStep',
        'parse',
      ]);
      expect(previews[0].data).toMatchObject({
        title: expect.any(String),
        steps: [],
      });
      expect(previews.at(-1)?.data).toMatchObject({
        steps: [expect.any(String), expect.any(String)],
      });
      expect(plain.find((step) => step.focus === 'render')?.data).toEqual(
        structured.events.find((frame) => frame.kind === 'complete')?.props,
      );
      expect(plain.some((step) => step.focus === 'component')).toBe(false);
    },
  );

  test(
    sdk +
      ' reports the failed HTTP exchange separately and ties transformation details to both observed requests',
    () => {
      const debugging = capture('debugging', sdk);
      const transformed = capture('request-transformation', sdk);

      const failed = map(debugging, 1);
      const retry = map(debugging, 2);
      const traces = map(transformed, 1).filter(
        (step) => step.focus === 'transform',
      );

      expect(
        failed.find((step) => step.focus === 'response')?.data,
      ).toMatchObject({ status: 403 });
      expect(failed.at(-1)?.focus).toBe('error');
      expect(
        retry.find((step) => step.focus === 'response')?.data,
      ).toMatchObject({ status: 200 });
      expect(traces).toHaveLength(2);
      for (const trace of traces)
        expect(trace.data).toBe(transformed.events[trace.index].transformation);
    },
  );

  test(
    sdk +
      ' distinguishes model confidence, view selection and an explicit manual choice',
    () => {
      const decisions = capture('decisions', sdk);
      const views = capture('ui-selection', sdk);

      const first = map(decisions, 1);
      const second = map(views, 2);

      expect(first.find((step) => step.focus === 'parse')?.data).toMatchObject({
        nextAction: 'record',
        confidence: expect.any(Number),
      });
      expect(first.at(-1)?.focus).toBe('choose');
      expect(map(decisions, 2).at(-1)?.focus).toBe('render');
      expect(map(views, 1).at(-1)?.data).toMatchObject({ manual: false });
      expect(second.find((step) => step.focus === 'parse')?.data).toMatchObject(
        { selected: [] },
      );
      expect(second.at(-1)?.focus).toBe('manual');
      expect(second.at(-1)?.data).toMatchObject({
        manual: true,
        selectedView: 'steps',
      });
    },
  );

  test(
    sdk + ' separates prediction context from a dismissal or accepted action',
    () => {
      const predictions = capture('predictions', sdk);

      const dismissed = map(predictions, 1);
      const chosen = map(predictions, 2);

      expect(dismissed.at(-1)?.focus).toBe('dismiss');
      expect(dismissed.at(-1)?.data).toMatchObject({
        dismissed: 'record',
        presentationOnly: true,
      });
      expect(chosen.at(-1)?.data).toMatchObject({ actionId: 'record' });
      for (const run of [dismissed, chosen]) {
        const parsed = run.find((step) => step.focus === 'parse');
        expect(parsed?.data).toBe(
          predictions.events[parsed?.index ?? 0].recipe,
        );
        expect(run[0].data).toMatchObject({ contextId: expect.any(String) });
      }
    },
  );
}

test('missing evidence cannot produce a component, an accepted proposal or a transformed request', () => {
  const recording = capture('request-transformation', 'react');
  const truncated = recording.events.filter(
    (frame) => frame.kind === 'user' || frame.kind === 'request',
  );

  const steps = map(recording, 1, truncated);

  expect(steps.map((step) => step.focus)).toEqual(['request']);
});

test('a late stream failure preserves earlier component evidence before the error', () => {
  const recording = capture('debugging', 'angular');
  const partial = recording.events.filter(
    (frame) => frame.turn === 2 && !['complete', 'accept'].includes(frame.kind),
  );
  const failed = {
    ...partial[partial.length - 1],
    kind: 'error' as const,
    status: 'error' as const,
    payload: { message: 'Stream failed' },
  };

  const steps = map(recording, 2, [...partial, failed]);

  expect(steps.some((step) => step.focus === 'component')).toBe(true);
  expect(steps.at(-1)?.focus).toBe('error');
});

test('a real 403 without the demo response marker does not blame the denial switch', () => {
  const recording = capture('debugging', 'react');
  const events = recording.events.map((frame) =>
    frame.kind === 'response'
      ? { ...frame, payload: { status: 403, source: 'provider' } }
      : frame,
  );

  const steps = map(recording, 1, events);

  expect(
    steps.find((step) => step.focus === 'response')?.explanation,
  ).not.toContain('demo server');
  expect(steps.at(-1)?.explanation).not.toContain('Deny requests');
  expect(steps.at(-1)?.data).toMatchObject({
    message: expect.stringContaining('Stream failed'),
  });
});

test('a later request in the same turn cannot reuse an earlier demo denial', () => {
  const recording = capture('debugging', 'angular');
  const events = recording.events.filter((frame) => frame.turn === 1);
  const request = events.find((frame) => frame.kind === 'request');
  if (!request) throw new Error('Missing debugging request');

  const steps = map(recording, 1, [
    ...events.filter((frame) => frame.kind !== 'error'),
    { ...request, payload: { requestId: 'next-attempt' } },
    ...events.filter((frame) => frame.kind === 'error'),
  ]);

  expect(steps.at(-1)?.explanation).not.toContain('Deny requests');
});

test('kit setup can be inspected before a prompt exists', () => {
  const recording = capture('ui-kits', 'react');

  const steps = map(recording, 1, recording.events.slice(0, 1));

  expect(steps.map((step) => step.focus)).toEqual(['schema']);
});

test('choosing a view manually requires no generated answer', () => {
  const recording = capture('ui-selection', 'angular');
  const manual = recording.events.filter((frame) => frame.kind === 'choose');

  const steps = map(recording, 2, manual);

  expect(steps.map((step) => step.focus)).toEqual(['manual']);
});

test('unvalidated prediction text never claims valid suggestions', () => {
  const recording = capture('predictions', 'react');
  const frames = recording.events
    .filter((frame) => frame.kind === 'event')
    .map((frame) => ({ ...frame, json: 'broken' }));

  const steps = map(recording, 1, frames);

  expect(steps).toEqual([]);
});
