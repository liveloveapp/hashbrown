import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { advancedSteps } from '../examples/quickstart/runtime/workbench-advanced-steps';
import type { TurnEvidence } from '../examples/quickstart/runtime/workbench-result-steps';

/** Fail the test immediately if the recording omits expected evidence. */
function required<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error('Missing evidence in the workbench capture.');
  return value;
}

function capture(
  lesson: WorkbenchCapture['lesson'],
  framework: WorkbenchCapture['framework'],
) {
  const path = join(
    __dirname,
    '../public/video/docs/canonical-workbench-' +
      lesson +
      '-' +
      framework +
      '-capture.json',
  );
  const recording = JSON.parse(readFileSync(path, 'utf8')) as WorkbenchCapture;
  expect(recording.lesson).toBe(lesson);
  expect(recording.framework).toBe(framework);
  return recording;
}

function steps(
  { events, lesson, framework }: WorkbenchCapture,
  turn = 1,
  end = events.length,
) {
  const frames = events
    .slice(0, end)
    .map((frame, index) => ({ frame, index }))
    .filter(
      ({ frame }) => frame.turn === turn || (turn === 1 && frame.turn === 0),
    );
  const result: {
    index: number;
    focus: string;
    actor: string;
    title: string;
    summary?: string;
    data: unknown;
  }[] = [];
  const add: TurnEvidence['add'] = (
    item,
    focus,
    actor,
    title,
    _explanation,
    _marker,
    detail,
  ) => {
    if (!item) return;
    expect(item.index).toBeGreaterThan(result.at(-1)?.index ?? -1);
    expect(detail?.data).toBeDefined();
    result.push({
      index: item.index,
      focus,
      actor,
      title,
      summary: detail?.summary,
      data: detail?.data,
    });
  };
  advancedSteps(lesson, {
    frames,
    complete: frames.find(({ frame }) => frame.kind === 'complete'),
    framework,
    add,
  });
  return result;
}

for (const sdk of ['angular', 'react'] as const) {
  test(
    sdk +
      ' separates retained text from actual SDK replacement and the next request',
    () => {
      const recording = capture('message-history', sdk);

      const first = steps(recording);
      const second = steps(recording, 2);

      expect(first.map((s) => s.focus)).toEqual([
        'request',
        'render',
        'save',
        'state',
        'restore',
      ]);
      expect(
        first
          .slice(-3)
          .map((s) => recording.events[s.index].history?.sdk.messages.length),
      ).toEqual([2, 0, 2]);
      expect(second.map((s) => s.focus)).toEqual(['request', 'render']);
      expect(second[0].data).toMatchObject({
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'assistant' }),
        ]),
      });
    },
  );

  test(sdk + ' waits for explicit load and save after a slot selection', () => {
    const recording = capture('save-text-conversations', sdk);

    const result = steps(recording);

    expect(result.map((s) => s.focus)).toEqual([
      'choose',
      'restore',
      'request',
      'render',
      'save',
    ]);
    expect(
      result.map((s) => recording.events[s.index].history?.sdk.messages.length),
    ).toEqual([0, 2, 3, 4, 4]);
    expect(steps(recording, 1, result[1].index).map((s) => s.focus)).toEqual([
      'choose',
    ]);
    expect(result.at(-1)?.data).toMatchObject({
      document: { messages: expect.any(Array) },
    });
  });

  test(
    sdk +
      ' distinguishes the classifier from the handler that supplies the reply',
    () => {
      const recording = capture('agent-decisions', sdk);

      const runs = [steps(recording), steps(recording, 2)];

      for (const [i, run] of runs.entries()) {
        const decision = required(run.find((s) => s.focus === 'decision'));
        expect(decision.data).toEqual(
          recording.events[decision.index].history?.agent,
        );
        expect(decision.data).toMatchObject({
          meta: { route: { confidence: expect.any(Number) } },
        });
        expect(run.find((s) => s.focus === 'handler')).toMatchObject({
          actor: 'Server',
          title: expect.stringContaining(i ? 'record' : 'clarify'),
        });
      }
    },
  );

  test(
    sdk +
      ' shows partial JSON, completed parsing and validated source independently',
    () => {
      const recording = capture('json-parser', sdk);

      const runs = [steps(recording), steps(recording, 2)];

      for (const run of runs) {
        const states = run.map(
          (s) => recording.events[s.index].history?.authoring,
        );
        expect(run.map((s) => s.focus)).toEqual([
          'request',
          'response',
          'parse',
          'parse',
          'render',
          'validate',
        ]);
        expect(states[1]?.json).toBeTruthy();
        expect(states[2]?.parser).toMatchObject({
          complete: false,
          value: expect.any(Object),
        });
        expect(states[3]?.parser.complete).toBe(true);
        expect(states[3]?.document).toBeNull();
        expect(states.at(-1)).toMatchObject({
          source: 'complete',
          document: expect.any(Object),
        });
      }
      expect(
        steps(recording, 1, required(runs[0].at(-1)).index).some(
          (s) => s.focus === 'validate',
        ),
      ).toBe(false);
    },
  );

  test(sdk + ' keeps review and edit distinct from applying the plan', () => {
    const recording = capture('natural-forms', sdk);

    const runs = [steps(recording), steps(recording, 2)];

    for (const [i, run] of runs.entries()) {
      expect(run.some((s) => s.focus === 'handler')).toBe(true);
      expect(
        run.slice(-3).map((s) => recording.events[s.index].payload),
      ).toEqual([
        { action: 'review-authoring' },
        { action: 'edit-authoring', field: 'step-0' },
        { action: 'apply-authoring' },
      ]);
      expect(
        run
          .slice(-3)
          .map((s) => recording.events[s.index].application.revision),
      ).toEqual([i, i, i + 1]);
      expect(run.slice(-3).map((s) => s.focus)).toEqual([
        'review',
        'edit',
        'accept',
      ]);
    }
  });

  test(
    sdk +
      ' separates replacing the idle title from subsequent draft and ready states',
    () => {
      const recording = capture('shared-state', sdk);

      const first = steps(recording);
      const second = steps(recording, 2);

      expect(
        first
          .filter((s) => ['edit', 'draft', 'ready'].includes(s.focus))
          .map((s) => recording.events[s.index].workflow?.state?.status),
      ).toEqual(['idle', 'draft', 'ready']);
      expect(
        second
          .filter((s) => ['draft', 'ready'].includes(s.focus))
          .map((s) => recording.events[s.index].workflow?.state?.status),
      ).toEqual(['draft', 'ready']);
    },
  );

  test(sdk + ' links both progress events to the current run only', () => {
    const recording = capture('activities', sdk);

    const runs = [steps(recording), steps(recording, 2)];

    for (const run of runs) {
      const request = required(run.find((s) => s.focus === 'request'));
      const {
        input: { runId },
      } = recording.events[request.index].payload as {
        input: { runId: string };
      };
      expect(
        run
          .filter((s) => ['progress', 'ready'].includes(s.focus))
          .map((s) => s.data),
      ).toMatchObject(
        ['context-checked', 'reply-complete'].map((stage) => ({
          content: { stage },
          links: { runId },
        })),
      );
    }
  });

  test(
    sdk +
      ' shows answers and resume in the interrupted turn and waits on the next batch',
    () => {
      const recording = capture('interrupts', sdk);

      const first = steps(recording);
      const second = steps(recording, 2);

      expect(first.map((s) => s.focus)).toEqual([
        'request',
        'approve',
        'edit',
        'edit',
        'resume',
        'resume',
        'render',
      ]);
      expect(first[2].title).not.toBe(first[3].title);
      expect(first[5].summary).toBe('Approved · Approved');
      expect(first.map((s) => recording.events[s.index].kind)).toEqual([
        'request',
        'pause',
        'form',
        'form',
        'resume',
        'request',
        'complete',
      ]);
      expect(second.map((s) => recording.events[s.index].kind)).toEqual([
        'request',
        'pause',
      ]);
      expect(
        steps(recording, 1, first[4].index).some((s) => s.focus === 'resume'),
      ).toBe(false);
    },
  );

  test(
    sdk +
      ' attributes code, host validation and outcomes to QuickJS and the browser',
    () => {
      const recording = capture('javascript-runtime', sdk);

      const runs = [1, 2, 3, 4, 5].map((turn) => steps(recording, turn));

      expect(runs.flat().some((s) => s.actor === 'Model')).toBe(false);
      expect(runs.map((run) => run.at(-1)?.focus)).toEqual([
        'render',
        'render',
        'error',
        'error',
        'render',
      ]);
      expect(runs[2][0].data).toBe('document.title;');
      expect(runs[2].some((s) => s.focus === 'handler')).toBe(false);
      expect(runs[3].find((s) => s.focus === 'validate')?.data).toMatchObject({
        args: { revision: '0' },
        error: expect.any(String),
      });
      expect(runs[4].at(-1)?.data).toMatchObject({
        result: { totalMinutes: 30 },
      });
    },
  );

  test(
    sdk +
      ' uses native Chrome preparation and requests, then explicit acceptance',
    () => {
      const recording = capture('local-models', sdk);

      const first = steps(recording);
      const second = steps(recording, 2);

      expect(
        first.filter((s) => s.focus === 'prepare').map((s) => s.data),
      ).toMatchObject([{ state: 'preparing' }, { state: 'ready' }]);
      for (const [i, run] of [first, second].entries()) {
        const request = required(run.find((s) => s.focus === 'request'));
        expect(request.data).toMatchObject({ url: 'native:chrome' });
        expect(request.data).not.toHaveProperty('status');
        expect(run.at(-1)).toMatchObject({
          focus: 'accept',
          data: { revision: i + 1 },
        });
      }
      expect(
        steps(recording, 1, required(first.at(-1)).index).at(-1)?.focus,
      ).toBe('render');
    },
  );

  test(sdk + ' orders server denials around the authorized request', () => {
    const recording = capture('public-endpoint', sdk);

    const result = steps(recording);

    expect(result.map((s) => s.focus)).toContain('allow');
    expect(
      result
        .filter((s) => ['policy', 'allow', 'owner'].includes(s.focus))
        .map((s) => s.data),
    ).toMatchObject([
      { action: 'unauthenticated-denial', status: 401 },
      { action: 'chat', status: 200 },
      { action: 'foreign-owner-denial', status: 404 },
    ]);
  });

  test(sdk + ' keeps unsaved messages until the explicit server reload', () => {
    const recording = capture('server-threads', sdk);

    const result = steps(recording);

    const evidence = result.filter((s) =>
      ['restore', 'compete', 'conflict'].includes(s.focus),
    );
    expect(
      evidence.map(
        (s) => recording.events[s.index].history?.sdk.messages.length,
      ),
    ).toEqual([2, 4, 4, 2]);
    expect(
      evidence.map(
        (s) => recording.events[s.index].history?.app.server?.version,
      ),
    ).toEqual([1, 1, 1, 2]);
    expect(evidence[2].data).toMatchObject({ status: 409 });
  });

  test(
    sdk +
      ' recovers and approves on turn zero and waits for an application receipt',
    () => {
      const recording = capture('production-recovery', sdk);

      const result = steps(recording, 0);

      expect(result.map((s) => s.focus)).toEqual([
        'restore',
        'approve',
        'resume',
        'resume',
        'handler',
        'accept',
      ]);
      expect(result.every((s) => recording.events[s.index].turn === 0)).toBe(
        true,
      );
      expect(result.at(-1)?.data).toMatchObject({
        revision: 1,
        plan: expect.any(Object),
      });
      expect(JSON.stringify(result)).not.toContain('"grant"');
      expect(
        steps(recording, 0, required(result.at(-1)).index).some(
          (s) => s.focus === 'accept',
        ),
      ).toBe(false);
    },
  );
}

test('a cancelled script stops in QuickJS without a result or model request', () => {
  const recording = capture('javascript-runtime', 'react');
  const index = recording.events.findIndex((e) => e.kind === 'javascript');
  const running = recording.events[index];
  const stopped = {
    ...running,
    javascript: {
      ...required(running.javascript),
      status: 'cancelled' as const,
      outcome: { error: 'Run cancelled' },
    },
  };

  const result = steps({
    ...recording,
    events: [
      running,
      stopped,
      { ...stopped, kind: 'cancel', status: 'cancelled' },
    ],
  });

  expect(result.map((s) => s.focus)).toEqual(['execute', 'cancel']);
  expect(result.at(-1)?.actor).toBe('QuickJS');
});

test('editing a field multiple times shows the final edit without committing it', () => {
  const recording = capture('natural-forms', 'react');
  const edit = required(
    recording.events.find(
      (e) =>
        e.kind === 'history-app' &&
        (e.payload as { action: string }).action === 'edit-authoring',
    ),
  );
  const input = [edit, edit, edit];

  const result = steps({ ...recording, events: input });

  expect(result.map((s) => s.focus)).toEqual(['edit']);
  expect(result[0].index).toBe(2);
});

test('a failed preparation cannot imply a ready local model', () => {
  const recording = capture('local-models', 'angular');
  const start = recording.events[0];
  const failure = {
    ...start,
    localModel: {
      ...required(start.localModel),
      state: 'error' as const,
      issue: 'Download failed',
    },
  };

  const result = steps({ ...recording, events: [start, failure] }, 0);

  expect(result.map((s) => s.title)).toEqual([
    'Prepares Chrome',
    'Preparation failed',
  ]);
  expect(result.at(-1)?.summary).toBe('Download failed');
});

test('a completed parser followed by a stopped source cannot validate a document', () => {
  const recording = capture('json-parser', 'react');
  const parsed = required(
    recording.events.find((event) => event.history?.authoring?.parser.complete),
  );
  const history = required(parsed.history);
  const stopped = {
    ...parsed,
    status: 'cancelled' as const,
    history: {
      ...history,
      authoring: { ...required(history.authoring), source: 'stopped' as const },
    },
  };

  const result = steps({ ...recording, events: [parsed, stopped] });

  expect(result.some((s) => s.focus === 'validate')).toBe(false);
});
