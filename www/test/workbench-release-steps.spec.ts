import { expect, test } from 'vitest';
import type { WorkbenchFrame } from '../examples/quickstart/runtime/workbench';
import { recordedResult } from '../examples/quickstart/runtime/workbench-recorded';
import { resultSteps } from '../examples/quickstart/runtime/workbench-result-steps';

function frame(
  kind: WorkbenchFrame['kind'],
  payload: unknown,
  release?: WorkbenchFrame['release'],
): WorkbenchFrame {
  return {
    kind,
    payload,
    release,
    sequence: 1,
    turn: 1,
    source: 'scripted',
    elapsedMs: 0,
    application: { revision: 0, plan: null },
    messages: [
      { role: 'user', id: 'u', content: 'Explain the returns policy.' },
    ],
    json: '',
    props: null,
    status: kind === 'complete' ? 'complete' : 'loading',
  };
}

test('subagent steps attribute replies by invocation, including repeated names and out-of-order completion', () => {
  const first = {
    name: 'Returns',
    subagentRunId: 'run/window',
    status: 'running' as const,
    reply: '',
  };
  const second = { ...first, subagentRunId: 'run/receipt' };
  const done = {
    ...second,
    status: 'complete' as const,
    reply: 'A receipt is required.',
  };
  const started = { kind: 'subagents' as const, runs: [first, second] };
  const partial = { kind: 'subagents' as const, runs: [first, done] };
  const events = [
    frame('parsed', started, started),
    frame('parsed', partial, partial),
    frame('parsed', partial, partial),
    { ...frame('cancel', {}, partial), status: 'cancelled' as const },
  ];

  const steps = resultSteps(events, 1, 'subagents', 'React');
  const earlier = recordedResult('subagents', events[0]);
  const latest = recordedResult('subagents', events[1]);

  expect(steps.map((s) => s.index)).toEqual([0, 1, 3]);
  expect(steps[1].detail?.data).toMatchObject(done);
  expect(steps[1].title).toContain('/receipt');
  expect(steps[1].explanation).toContain('/window');
  expect(steps[2].focus).toBe('cancel');
  expect(earlier?.runs).toEqual([first, second]);
  expect(latest?.runs).toEqual([first, done]);
});

test('consecutive start events use the first concurrent snapshot without showing a future reply', () => {
  const first = {
    name: 'Research',
    subagentRunId: 'research',
    status: 'running' as const,
    reply: '',
  };
  const second = { ...first, name: 'Review', subagentRunId: 'review' };
  const one = { kind: 'subagents' as const, runs: [first] };
  const both = { ...one, runs: [first, second] };
  const complete = {
    ...both,
    runs: both.runs.map((run) => ({
      ...run,
      status: 'complete' as const,
      reply: 'Done',
    })),
  };
  const partial = { ...both, runs: [complete.runs[0], second] };
  const events = [
    frame('request', { attempt: 1 }),
    frame('parsed', one, one),
    frame('parsed', both, both),
    frame('parsed', partial, partial),
    frame('parsed', complete, complete),
    frame('complete', {}, complete),
  ];

  const steps = resultSteps(events, 1, 'subagents', 'React');
  const initial = resultSteps(events.slice(0, 2), 1, 'subagents', 'React');

  expect(steps.map((step) => step.focus)).toEqual([
    'request',
    'progress',
    'handler',
    'ready',
    'render',
  ]);
  expect(steps.map((step) => step.index)).toEqual([0, 2, 3, 4, 5]);
  expect(steps[1].detail?.data).toEqual(both.runs);
  expect(initial[1].detail?.data).toEqual(one.runs);
});

test('a rejected request alone does not claim a retry or a successful stream', () => {
  const release = { kind: 'http-retries' as const, statuses: [429], reply: '' };
  const events = [
    frame('request', { attempt: 1 }),
    frame('response', { attempt: 1, status: 429 }),
    frame('parsed', release, release),
  ];

  const steps = resultSteps(events, 1, 'http-retries', 'Angular');
  const result = recordedResult('http-retries', events.at(-1));

  expect(steps.map((s) => s.focus)).toEqual(['request', 'response']);
  expect(result?.facts).toMatchObject([
    { label: 'Attempt 1', value: 'HTTP 429' },
  ]);
  expect(result?.text).toBeFalsy();
});

test('a retry stays in the original turn and displays only the accepted reply', () => {
  const first = { kind: 'http-retries' as const, statuses: [429], reply: '' };
  const second = { ...first, statuses: [429, 200] };
  const done = { ...second, reply: 'Request accepted.' };
  const events = [
    frame('request', { attempt: 1 }),
    frame('parsed', first, first),
    frame('request', { attempt: 2 }),
    frame('parsed', second, second),
    frame('parsed', done, done),
    frame('complete', {}, done),
  ];

  const steps = resultSteps(events, 1, 'http-retries', 'Angular');
  const result = recordedResult('http-retries', events.at(-1));

  expect(steps.map((s) => s.focus)).toEqual([
    'request',
    'response',
    'policy',
    'ready',
    'render',
  ]);
  expect(steps.map((s) => s.actor)).toEqual([
    'Hashbrown',
    'Browser',
    'Hashbrown',
    'Browser',
    'Angular',
  ]);
  expect(result?.facts.map((f) => f.value)).toEqual(['HTTP 429', 'HTTP 200']);
  expect(result?.text).toBe(done.reply);
});
