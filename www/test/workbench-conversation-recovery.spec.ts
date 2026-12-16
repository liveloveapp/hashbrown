import { createChatRuntime, type TransportRequest } from '@hashbrownai/core';
import { expect, test } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import {
  conversationRecoverySteps,
  isConversationRecoveryResult,
} from '../examples/quickstart/runtime/workbench-conversation-recovery';
import {
  createConversationRecoverySession,
  settleLabelLookup,
} from '../examples/quickstart/runtime/workbench-conversation-recovery-session';

function scenario(
  mapRequest: (request: TransportRequest) => TransportRequest = (request) =>
    request,
) {
  const store = createWorkbenchStore('text', { scripted: true });
  const lesson = createConversationRecoverySession(store, 5);
  const chat = createChatRuntime({
    ...lesson.configuration,
    transport: {
      name: 'capture-recovery',
      send: (request) =>
        lesson.configuration.transport.send(mapRequest(request)),
    },
    debounce: 0,
  });
  const cleanup = chat.start();
  const start = (unavailable: boolean) =>
    lesson.restore(unavailable, (snapshot) =>
      chat.restoreConversation(snapshot, {
        expectedRevision: chat.recovery().revision,
      }),
    );
  const observe = () =>
    lesson.observe({
      pending: chat.pendingConversationRecovery(),
      resume: chat.resumeConversationRecovery,
      busy: chat.isResuming() || chat.isLoading(),
      finishReason: chat.lastRunFinishReason(),
      error: chat.error(),
    });
  return { store, chat, start, observe, lesson, cleanup };
}

test('a restored call is inert and submits one matched result without invoking the handler', async () => {
  const { store, chat, start, observe, cleanup } = scenario();

  try {
    start(false);
    observe();
    expect(chat.pendingConversationRecovery()?.toolCalls).toEqual([
      {
        id: 'label-1041',
        name: 'createReturnLabel',
        arguments: { orderId: 1041 },
      },
    ]);
    expect(
      store.getSnapshot().events.filter((event) => event.kind === 'request'),
    ).toHaveLength(0);
    await expect
      .poll(() => {
        observe();
        return store.getSnapshot().status;
      })
      .toBe('complete');
    const { events } = store.getSnapshot();
    const frames = events.map((frame, index) => ({ frame, index }));
    const steps: string[] = [];
    conversationRecoverySteps({
      frames,
      framework: 'React',
      complete: frames.at(-1),
      add: (_frame, focus) => steps.push(focus),
    });

    expect(steps).toEqual(['restore', 'validate', 'resume', 'render']);
    expect(events.filter((event) => event.kind === 'request')).toHaveLength(1);
    expect(
      events.find((event) => event.kind === 'request')?.payload,
    ).toMatchObject({
      input: {
        forwardedProps: {
          hashbrown: {
            recovery: {
              version: 1,
              serverRevision: 7,
              outcomes: [{ toolCallId: 'label-1041', status: 'result' }],
            },
          },
        },
        messages: expect.arrayContaining([
          expect.objectContaining({
            role: 'tool',
            toolCallId: 'label-1041',
            content: '{"labelId":"RL-1041"}',
          }),
        ]),
      },
    });
    expect(events.at(-1)?.release).toMatchObject({
      kind: 'conversation-recovery',
      phase: 'complete',
      outcome: 'result',
      labelId: 'RL-1041',
      toolExecutions: 0,
    });
    expect(chat.pendingConversationRecovery()).toBeUndefined();
  } finally {
    cleanup();
  }
});

test('a stopped lookup cannot resume after a fresh unavailable run or a subsequent successful lookup', async () => {
  const { store, start, observe, lesson, cleanup } = scenario();

  try {
    start(false);
    observe();
    lesson.stop();
    start(true);
    observe();
    await expect
      .poll(() => {
        observe();
        return store.getSnapshot().status;
      })
      .toBe('complete');
    const unavailable = store.getSnapshot();
    start(false);
    observe();
    await expect
      .poll(() => {
        observe();
        return store.getSnapshot().status;
      })
      .toBe('complete');

    expect(unavailable.frame?.release).toMatchObject({
      phase: 'complete',
      outcome: 'unavailable',
      labelId: null,
      toolExecutions: 0,
    });
    expect(
      unavailable.events.find((event) => event.kind === 'request')?.payload,
    ).toMatchObject({
      input: {
        messages: expect.arrayContaining([
          expect.objectContaining({
            role: 'tool',
            content: expect.stringContaining('"effect":"unknown"'),
          }),
        ]),
      },
    });
    expect(store.getSnapshot().frame?.release).toMatchObject({
      outcome: 'result',
      labelId: 'RL-1041',
    });
    expect(
      store
        .getSnapshot()
        .events.filter((event) => event.kind === 'request')
        .map((event) => event.turn),
    ).toEqual([2, 3]);
  } finally {
    cleanup();
  }
});

test('the scripted server rejects a label supplied against another revision', async () => {
  const { store, start, observe, cleanup } = scenario((request) => ({
    ...request,
    input: {
      ...request.input,
      forwardedProps: {
        hashbrown: {
          recovery: {
            version: 1,
            serverRevision: 8,
            outcomes: [{ toolCallId: 'label-1041', status: 'result' }],
          },
        },
      },
    },
  }));

  try {
    start(false);
    observe();

    await expect
      .poll(() => {
        observe();
        return store.getSnapshot().status;
      })
      .toBe('error');
    expect(
      store.getSnapshot().events.filter((event) => event.kind === 'request'),
    ).toHaveLength(1);
  } finally {
    cleanup();
  }
});

test('a different order, revision, call ID or unhandled interrupt cannot claim the carrier receipt', () => {
  const call = {
    id: 'label-1041',
    name: 'createReturnLabel',
    arguments: { orderId: 1041 },
  };
  const pending = {
    id: 'local',
    serverRevision: 7,
    toolCalls: [call],
    interrupts: [],
  };
  const mismatches = [
    { ...pending, serverRevision: 8 },
    { ...pending, toolCalls: [{ ...call, id: 'another-call' }] },
    { ...pending, toolCalls: [{ ...call, arguments: { orderId: 1042 } }] },
    { ...pending, interrupts: [{ id: 'decision', reason: 'approval' }] },
  ];

  for (const batch of mismatches)
    expect(() => settleLabelLookup(batch, false)).toThrow();
});

test('capture validation rejects invented labels, contradictory outcomes and duplicate executions', () => {
  const result = {
    kind: 'conversation-recovery',
    phase: 'complete',
    serverRevision: 7,
    toolCallId: 'label-1041',
    outcome: 'result',
    labelId: 'RL-1041',
    toolExecutions: 0,
  };
  const invalid = [
    { ...result, labelId: 'RL-999' },
    { ...result, outcome: 'unavailable' },
    { ...result, toolExecutions: 1 },
    { ...result, phase: 'pending' },
  ];

  const accepted = [result, ...invalid].filter(isConversationRecoveryResult);

  expect(accepted).toEqual([result]);
});
