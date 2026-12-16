import { expect, test } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import {
  createReleaseWorkbenchTransport,
  isWorkbenchReleaseResult,
  orderRows,
  releaseDisplayResult,
  releaseResult,
} from '../examples/quickstart/runtime/workbench-release';
import { workbenchExchanges } from '../examples/quickstart/runtime/workbench-requests';

const request = {
  input: {
    threadId: 'thread',
    runId: 'run',
    messages: [],
    tools: [],
    context: [],
    forwardedProps: {},
    state: {},
  },
  signal: new AbortController().signal,
  attempt: 1,
  maxAttempts: 1,
  requestId: 'request',
};

test('a retry captures two attempts under one user turn and a single accepted stream', async () => {
  const store = createWorkbenchStore('text', { scripted: true });
  const transport = createReleaseWorkbenchTransport(store, 'http-retries');
  store.send('Explain the returns policy.');

  const response = await transport.send(request);
  const events = [];
  for await (const event of response.events) events.push(event);
  const { events: frames } = store.getSnapshot();
  const attempts = workbenchExchanges(frames, {})[0].exchanges;

  expect(attempts.map((item) => item.httpStatus)).toEqual([429, 200]);
  expect(attempts[1].name).toBe('Retry');
  expect(attempts[1].request).toMatchObject({
    requestId: request.requestId,
    attempt: 2,
  });
  expect(
    frames.filter((f) => f.kind === 'parsed').map((f) => f.release),
  ).toEqual([
    { kind: 'http-retries', statuses: [429], retryAfter: 1, reply: '' },
    { kind: 'http-retries', statuses: [429, 200], retryAfter: 1, reply: '' },
  ]);
  expect(events.filter((event) => event.type === 'RUN_STARTED')).toHaveLength(
    1,
  );
  expect(events).toContainEqual(
    expect.objectContaining({
      type: 'TEXT_MESSAGE_CONTENT',
      delta: 'Returns are accepted within 30 days with a receipt.',
    }),
  );
  expect(events.at(-1)).toMatchObject({
    type: 'RUN_FINISHED',
    metadata: { hashbrown: { finishReason: 'stop' } },
  });
  expect(frames[0].application.plan).toBeNull();
});

test('the subagent presentation joins replies by invocation within the current run only', () => {
  const messages = [
    { role: 'assistant', content: 'Old reply', subagentRunId: 'older-review' },
    {
      role: 'assistant',
      content: 'The return window is 30 days.',
      subagentRunId: 'run-research',
    },
  ];
  const runs = [
    {
      runId: 'older',
      subagentRunId: 'older-review',
      name: 'Review',
      status: 'complete',
    },
    {
      runId: 'run',
      subagentRunId: 'run-review',
      name: 'Review',
      status: 'running',
    },
    {
      runId: 'run',
      subagentRunId: 'run-research',
      name: 'Research',
      status: 'complete',
    },
  ] as const;

  const result = releaseResult(runs, messages, 'run');

  expect(result).toEqual({
    kind: 'subagents',
    runs: [
      {
        subagentRunId: 'run-review',
        name: 'Review',
        status: 'running',
        reply: '',
      },
      {
        subagentRunId: 'run-research',
        name: 'Research',
        status: 'complete',
        reply: 'The return window is 30 days.',
      },
    ],
  });
  expect(isWorkbenchReleaseResult(result)).toBe(true);
});

test('release observations exclude empty runs, invalid statuses and non-text messages', () => {
  const run = {
    name: 'Review',
    subagentRunId: 'r',
    status: 'running',
    reply: '',
  };
  const invalid = [
    { kind: 'subagents', runs: [] },
    { kind: 'subagents', runs: [null] },
    { kind: 'subagents', runs: [{ ...run, name: ' ' }] },
    { kind: 'subagents', runs: [{ ...run, subagentRunId: '' }] },
    { kind: 'subagents', runs: [{ ...run, status: 'ok' }] },
    { kind: 'subagents', runs: [run, run] },
    { kind: 'http-retries', statuses: ['429'], reply: '' },
    { kind: 'http-retries', statuses: [429], reply: 'Premature reply' },
    { kind: 'http-retries', statuses: [200, 429], reply: '' },
    { kind: 'http-retries', statuses: [429, 200], reply: {} },
  ];

  const accepted = invalid.filter(isWorkbenchReleaseResult);

  expect(accepted).toEqual([]);
});

test('stopping a subagent run preserves finished replies without showing pending work as running', () => {
  const release = {
    kind: 'subagents',
    runs: [
      {
        subagentRunId: 'r',
        name: 'Research',
        status: 'complete',
        reply: 'Done.',
      },
      { subagentRunId: 'v', name: 'Review', status: 'running', reply: '' },
    ],
  } as const;

  const result = releaseDisplayResult({ release, status: 'cancelled' });

  expect(result).toEqual({
    kind: 'subagents',
    runs: [release.runs[0], { ...release.runs[1], status: 'stopped' }],
  });
  expect(release.runs[1].status).toBe('running');
});

test('cancellation during retry backoff cannot append a success to a new turn', async () => {
  const store = createWorkbenchStore('text', { scripted: true });
  const transport = createReleaseWorkbenchTransport(store, 'http-retries');
  const controller = new AbortController();
  store.send('Explain the returns policy.');
  const response = await transport.send({
    ...request,
    signal: controller.signal,
  });
  const pending = response.events[Symbol.asyncIterator]().next();
  await expect
    .poll(() => store.getSnapshot().frame?.release)
    .toMatchObject({ statuses: [429] });

  store.settle('cancelled');
  controller.abort();
  store.send('Explain the returns policy.');

  await expect(pending).resolves.toMatchObject({ done: true });
  expect(store.getSnapshot().frame?.kind).toBe('user');
  expect(store.getSnapshot().frame?.release).toBeUndefined();
});

test('a failure between two successful order lookups prevents grouping', () => {
  const call = {
    name: 'lookupOrder',
    kind: 'server',
    status: 'complete',
    args: null,
    outcome: 'success',
  } as const;
  const calls = [
    { ...call, toolCallId: 'a', label: 'Order #1' },
    {
      ...call,
      toolCallId: 'b',
      label: 'Order #2 failed',
      outcome: 'failure' as const,
      error: { message: 'Timed out' },
    },
    { ...call, toolCallId: 'c', label: 'Order #3' },
  ];

  const rows = orderRows(calls);

  expect(rows.map((row) => row.calls.map((item) => item.toolCallId))).toEqual([
    ['a'],
    ['b'],
    ['c'],
  ]);
  expect(rows[1].error).toBe('Timed out');
  expect(
    isWorkbenchReleaseResult({ kind: 'tool-grouping', rows: [{ calls: [] }] }),
  ).toBe(false);
});

test('Retry-After beyond the five-second budget leaves the original 429 and no stream', async () => {
  const store = createWorkbenchStore('text', { scripted: true });
  const transport = createReleaseWorkbenchTransport(
    store,
    'http-retries',
    () => 6,
  );
  store.send('Explain the returns policy.');

  const response = await transport.send(request);
  const firstEvent = response.events[Symbol.asyncIterator]().next();
  await expect(firstEvent).rejects.toThrow(/429/);
  const frames = store.getSnapshot().events;

  expect(store.getSnapshot().status).toBe('error');
  expect(
    frames
      .filter((frame) => frame.kind === 'parsed')
      .map((frame) => frame.release),
  ).toEqual([
    { kind: 'http-retries', statuses: [429], retryAfter: 6, reply: '' },
  ]);
  expect(frames.filter((frame) => frame.kind === 'request')).toHaveLength(1);
});
