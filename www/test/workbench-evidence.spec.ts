import type { Chat } from '@hashbrownai/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workbenchExcerpts } from '../src/lib/workbench-source-excerpts';
import { WORKBENCH_LESSON_FILES } from '../src/lib/workbench-source-files';
import { expect, test } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import {
  isSourcesAttributionResult,
  sourcesAttributionBatches,
  sourcesAttributionResult,
} from '../examples/quickstart/runtime/workbench-sources-attribution';
import {
  isProviderCodeExecutionResult,
  providerCodeExecutionBatches,
  providerCodeExecutionResult,
} from '../examples/quickstart/runtime/workbench-provider-code-execution';
import { createEvidenceTransport } from '../examples/quickstart/runtime/workbench-evidence-chat';

test('collects first source IDs and every attribution owner from this turn alone', () => {
  const attribution = {
    provider: 'google',
    kind: 'search-suggestions',
    mustRender: true,
    html: 'Return label',
  } as const;
  const first = {
    id: 'policy',
    kind: 'document',
    title: 'Returns policy',
  } as const;
  const messages: Chat.AnyMessage[] = [
    {
      id: 'previous',
      role: 'assistant',
      toolCalls: [],
      sources: [{ ...first, id: 'old' }],
    },
    { id: 'user', role: 'user', content: 'Order #1041' },
    {
      id: 'one',
      role: 'assistant',
      toolCalls: [],
      content: 'Bring your receipt.',
      sources: [first],
      attribution: [attribution],
    },
    {
      id: 'two',
      role: 'assistant',
      toolCalls: [],
      content: 'Keep your label.',
      sources: [
        { ...first, title: 'Repeated' },
        { ...first, id: 'carrier', title: 'Carrier requirements' },
      ],
      attribution: [attribution, attribution],
    },
  ];

  const result = sourcesAttributionResult(messages);

  expect(result?.sources.map((s) => s.title)).toEqual([
    'Returns policy',
    'Carrier requirements',
  ]);
  expect(result?.attributions.map((a) => a.assistantMessageId)).toEqual([
    'one',
    'two',
    'two',
  ]);
  expect(result?.attributions[2].attribution).toEqual(attribution);
  expect(isSourcesAttributionResult(result)).toBe(true);
  expect(
    isSourcesAttributionResult({
      ...result,
      attributions: [{ assistantMessageId: 'unknown', attribution }],
    }),
  ).toBe(false);
  expect(
    isSourcesAttributionResult({ ...result, sources: [first, first] }),
  ).toBe(false);
});

test('provider display requires an SDK provider call and the matching container file', () => {
  const call: Chat.ServerToolCall = {
    toolCallId: 'id',
    name: 'code_interpreter',
    kind: 'provider',
    builtin: 'code_execution',
    status: 'complete',
    outcome: 'success',
    args: { code: 'print(42)' },
    result: {
      status: 'fulfilled',
      value: JSON.stringify({
        type: 'code_interpreter_call',
        id: 'id',
        container_id: 'c',
        outputs: [{ type: 'logs', logs: '42' }],
      }),
    },
  };
  const file = {
    id: 'citation',
    kind: 'file',
    title: 'refund-1041.csv',
    fileId: 'file',
    containerId: 'c',
  } as const;
  const answer = {
    role: 'assistant',
    id: 'answer',
    toolCalls: [],
    serverToolCalls: [call],
    citations: [{ sourceId: file.id }],
    sources: [
      { ...file, id: 'other', containerId: 'other' },
      { ...file, id: 'old', title: 'old.csv' },
      file,
    ],
  } satisfies Chat.AnyMessage;

  const result = providerCodeExecutionResult([answer]);
  const unrelated = providerCodeExecutionResult([
    { ...answer, serverToolCalls: [{ ...call, kind: 'server' }] },
  ]);
  const malformed = providerCodeExecutionResult([
    {
      ...answer,
      serverToolCalls: [
        { ...call, result: { status: 'fulfilled', value: 'malformed' } },
      ],
    },
  ]);

  expect(result).toMatchObject({
    code: 'print(42)',
    output: '42',
    file: { title: file.title, containerId: 'c', fileId: 'file' },
  });
  expect(isProviderCodeExecutionResult(result)).toBe(true);
  expect(
    isProviderCodeExecutionResult({ ...result, file: { title: 42 } }),
  ).toBe(false);
  expect(unrelated).toBeUndefined();
  expect(malformed?.output).toBeUndefined();
});

for (const sdk of ['react', 'angular'] as const) {
  test(`${sdk} evidence lessons expose each projection and display path`, () => {
    const read = (path: string) =>
      readFileSync(
        join(import.meta.dirname, '../examples/quickstart', path),
        'utf8',
      );

    const highlights = (
      ['sources-attribution', 'provider-code-execution'] as const
    ).map((lesson) =>
      Array.from(
        workbenchExcerpts(
          lesson,
          WORKBENCH_LESSON_FILES[lesson][sdk],
          read,
        ).values(),
      ).flatMap((ranges) => Object.keys(ranges)),
    );

    expect(highlights[0]).toEqual(
      expect.arrayContaining([
        'request',
        'state',
        'response',
        'citation',
        'render',
        'cancel',
        'error',
      ]),
    );
    expect(highlights[1]).toEqual(
      expect.arrayContaining([
        'request',
        'call',
        'execute',
        'response',
        'citation',
        'render',
        'cancel',
        'error',
      ]),
    );
  });

  test(`${sdk} embeds source and provider examples beside their contracts`, () => {
    const read = (path: string) =>
      readFileSync(
        join(import.meta.dirname, '../content/docs', sdk, path),
        'utf8',
      );

    const tools = read('concept/functions.md').split('#### Citations')[1];
    const providers = ['platform/openai.md', 'platform/azure.md'].map(
      (path) =>
        read(path)
          .split('## Code Execution')[1]
          ?.split('## Sending Activities')[0],
    );

    expect(tools).toContain(`/docs/${sdk}/concept/sources-attribution`);
    expect(read('concept/sources-attribution.md')).toContain(
      '<hb-workbench lesson="sources-attribution">',
    );
    for (const provider of providers)
      expect(provider).toContain(
        '<hb-workbench lesson="provider-code-execution">',
      );
  });
}

test('scripted provider events carry the call, arguments, authoritative result and file annotation', () => {
  const batches = providerCodeExecutionBatches('run');

  const events = batches.flat();
  const codes = events
    .filter((e) => e.type === 'TOOL_CALL_ARGS')
    .map((e) => e.delta)
    .join('');

  expect(events[0]).toMatchObject({
    type: 'TOOL_CALL_START',
    metadata: { 'b4.step': { kind: 'provider', builtin: 'code_execution' } },
  });
  expect(JSON.parse(codes).code).toContain('refund-1041.csv');
  expect(events.find((e) => e.type === 'TOOL_CALL_RESULT')).toMatchObject({
    metadata: { 'b4.step': { status: 'completed' } },
  });
  expect(events.at(-1)).toMatchObject({
    type: 'TEXT_MESSAGE_END',
    metadata: {
      'b4.answer': { sources: [{ kind: 'file', title: 'refund-1041.csv' }] },
    },
  });
});

test('a cancelled source stream cannot append subsequent scripted responses', async () => {
  const store = createWorkbenchStore('text', { scripted: true });
  const transport = createEvidenceTransport(store, sourcesAttributionBatches);
  const controller = new AbortController();
  store.send('Order #1041');

  const response = await transport.send({
    input: {
      threadId: 'thread',
      runId: 'run',
      messages: [],
      tools: [],
      context: [],
      forwardedProps: {},
      state: {},
    },
    requestId: 'req',
    attempt: 1,
    maxAttempts: 1,
    signal: controller.signal,
  });
  const iterator = response.events[Symbol.asyncIterator]();
  const first = await iterator.next();
  controller.abort();
  const next = await iterator.next();

  expect(first.value.type).toBe('RUN_STARTED');
  expect(next.done).toBe(true);
});
