import { type AGUIEvent, EventType } from '@ag-ui/core';
import {
  type Chat,
  getServerToolCallLabel,
  groupServerToolCalls,
  HttpTransport,
  type SubagentRun,
  type Transport,
} from '@hashbrownai/core';
import type { WorkbenchFrame, WorkbenchStore } from './workbench';
import { createWorkbenchTransport } from './workbench-transport';
import type {
  OrderRow,
  ReleaseDemoKind,
  WorkbenchReleaseResult,
} from './workbench-release-result';

export {
  isWorkbenchReleaseResult,
  type WorkbenchReleaseResult,
  type ReleaseDemoKind,
} from './workbench-release-result';

const url = '/api/chat';
function reply(
  messageId: string,
  delta: string,
  subagentRunId?: string,
): AGUIEvent[] {
  return [
    {
      type: EventType.TEXT_MESSAGE_START,
      messageId,
      role: 'assistant',
      subagentRunId,
    },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta, subagentRunId },
    { type: EventType.TEXT_MESSAGE_END, messageId, subagentRunId },
  ];
}

function orderEvents(runId: string): AGUIEvent[][] {
  const parentMessageId = runId + '-orders';
  return [1041, 1042, 1043].map((orderId) => {
    const toolCallId = runId + '-' + orderId;
    const failed = orderId === 1043;
    const step = {
      v: 1,
      kind: 'server',
      toolCallId,
      status: failed ? 'failed' : 'completed',
      label: 'Order #' + orderId + (failed ? ' failed' : ' found'),
      ...(failed
        ? { error: { message: 'Order service timed out.', code: 'TIMEOUT' } }
        : {}),
    };
    return [
      {
        type: EventType.TOOL_CALL_START,
        toolCallId,
        parentMessageId,
        toolCallName: 'lookupOrder',
      },
      {
        type: EventType.TOOL_CALL_ARGS,
        toolCallId,
        delta: JSON.stringify({ orderId }),
      },
      { type: EventType.TOOL_CALL_END, toolCallId },
      { type: EventType.CUSTOM, name: 'b4.step', value: step },
      {
        type: EventType.TOOL_CALL_RESULT,
        toolCallId,
        messageId: toolCallId + '-result',
        role: 'tool',
        content: JSON.stringify(step.error ?? { orderId }),
      },
    ];
  });
}

/** Group the SDK's server calls within one assistant message, retaining failed calls separately. */
export function orderRows(
  calls: readonly Chat.ServerToolCall[],
): readonly OrderRow[] {
  const grouped = groupServerToolCalls(calls, {
    labels: {
      lookupOrder: { group: (members) => members.length + ' orders found' },
    },
  });
  return grouped.flatMap((row): OrderRow[] => {
    if (row.kind !== 'group' && row.status !== 'complete') return [];
    const members = row.kind === 'group' ? row.calls : [row];
    return [
      {
        label: row.kind === 'group' ? row.label : getServerToolCallLabel(row),
        calls: members.map((call) => ({
          toolCallId: call.toolCallId,
          label: getServerToolCallLabel(call),
        })),
        ...(row.kind !== 'group' && row.error
          ? { error: row.error.message }
          : {}),
      },
    ];
  });
}

function subagentEvents(runId: string): AGUIEvent[][] {
  const windowId = runId + '/window';
  const receiptId = runId + '/receipt';
  return [
    [
      {
        type: EventType.SUBAGENT_STARTED,
        name: 'Returns',
        subagentRunId: windowId,
      },
      {
        type: EventType.SUBAGENT_STARTED,
        name: 'Returns',
        subagentRunId: receiptId,
      },
    ],
    [
      ...reply(receiptId + '-reply', 'A receipt is required.', receiptId),
      { type: EventType.SUBAGENT_FINISHED, subagentRunId: receiptId },
    ],
    [
      ...reply(windowId + '-reply', 'The return window is 30 days.', windowId),
      { type: EventType.SUBAGENT_FINISHED, subagentRunId: windowId },
    ],
  ];
}

function eventResponse(batches: AGUIEvent[][]): Response {
  const encoder = new TextEncoder();
  let cancelled = false;
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const batch = batches[index++];
      if (!batch) {
        controller.close();
        return;
      }
      // Leave enough time to see intermediate states in the browser.
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (!cancelled) {
        controller.enqueue(
          encoder.encode(
            batch
              .map((event) => 'data: ' + JSON.stringify(event) + '\n\n')
              .join(''),
          ),
        );
      }
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

/** Feed a scripted HTTP endpoint into the real SDK transport without network requests. */
export function createReleaseDemoTransport(
  kind: ReleaseDemoKind,
  onResponse: (status: number) => void,
  retryAfter: 1 | 6 = 1,
): Transport {
  return {
    name: 'release-demo',
    send(request) {
      let firstAttempt = true;
      const { threadId, runId } = request.input;
      const transport = new HttpTransport({
        baseUrl: url,
        retry:
          kind === 'http-retries'
            ? {
                maxRetries: 2,
                maxElapsedMs: 5_000,
                delayMs: 500,
                shouldRetry: ({ status }) => status === 429,
              }
            : undefined,
        fetchImpl: async () => {
          if (kind === 'http-retries' && firstAttempt) {
            firstAttempt = false;
            onResponse(429);
            return new Response('Try again shortly.', {
              status: 429,
              headers: { 'Retry-After': String(retryAfter) },
            });
          }
          onResponse(200);
          return eventResponse([
            [{ type: EventType.RUN_STARTED, threadId, runId }],
            ...(kind === 'tool-grouping'
              ? orderEvents(runId)
              : kind === 'subagents'
                ? subagentEvents(runId)
                : [
                    reply(
                      runId + '-reply',
                      'Returns are accepted within 30 days with a receipt.',
                    ),
                  ]),
            [
              {
                type: EventType.RUN_FINISHED,
                threadId,
                runId,
                metadata: { hashbrown: { finishReason: 'stop' } },
              },
            ],
          ]);
        },
      });
      return transport.send(request);
    },
  };
}

/** Captures each HTTP attempt, including the rejection that the SDK retries internally. */
export function createReleaseWorkbenchTransport(
  store: WorkbenchStore,
  kind: string,
  readRetryAfter: () => 1 | 6 = () => 1,
) {
  if (
    kind !== 'tool-grouping' &&
    kind !== 'subagents' &&
    kind !== 'http-retries'
  )
    throw new Error('Expected a scripted workbench lesson.');
  let runId: string | undefined;
  const delegate: Transport = {
    name: 'scripted',
    send(request) {
      runId = request.input.runId;
      const turn = store.getSnapshot().turn;
      const { input, requestId, signal } = request;
      const retryAfter = readRetryAfter();
      let statuses: readonly number[] = [];
      store.record('source', { source: 'scripted' });
      return createReleaseDemoTransport(
        kind,
        (status) => {
          const snapshot = store.getSnapshot();
          if (
            signal.aborted ||
            snapshot.turn !== turn ||
            snapshot.status !== 'loading' ||
            runId !== input.runId
          )
            return;
          statuses = [...statuses, status];
          const attempt = statuses.length;
          const details = { source: 'scripted', requestId, url, attempt };
          if (attempt > 1)
            store.record('request', { ...details, input }, requestId);
          store.record('response', { ...details, status }, requestId);
          if (kind === 'http-retries')
            store.record('parsed', {
              kind,
              statuses,
              retryAfter,
              reply: '',
            } satisfies WorkbenchReleaseResult);
        },
        retryAfter,
      ).send(request);
    },
  };
  return {
    ...createWorkbenchTransport(store, delegate, url, { source: 'scripted' }),
    get runId() {
      return runId;
    },
    kind,
  };
}

interface ReleaseMessage {
  readonly serverToolCalls?: readonly Chat.ServerToolCall[];
  readonly id?: string;
  readonly role: string;
  readonly content?: unknown;
  readonly subagentRunId?: string;
}

/** Preserve partial replies while distinguishing a stopped chat from an active child run. */
export function releaseDisplayResult(
  frame: Pick<WorkbenchFrame, 'release' | 'status'> | null,
) {
  const result = frame?.release;
  if (
    result?.kind !== 'subagents' ||
    (frame?.status !== 'cancelled' && frame?.status !== 'error')
  )
    return result;
  return {
    ...result,
    runs: result.runs.map((run) =>
      run.status === 'running' ? { ...run, status: 'stopped' } : run,
    ),
  };
}

/** Associates SDK messages with their invocation, independent of arrival order. */
export function releaseResult(
  runs: readonly SubagentRun[],
  messages: readonly ReleaseMessage[],
  runId: string,
): WorkbenchReleaseResult | undefined {
  const current = runs.flatMap(
    ({ subagentRunId, name, status, runId: parent }) => {
      if (parent !== runId || (status !== 'running' && status !== 'complete'))
        return [];
      const reply = messages.find(
        (message) =>
          message.role === 'assistant' &&
          message.subagentRunId === subagentRunId,
      )?.content;
      return [
        {
          subagentRunId,
          name: name ?? subagentRunId,
          status,
          reply: typeof reply === 'string' ? reply : '',
        },
      ];
    },
  );
  return current.length ? { kind: 'subagents', runs: current } : undefined;
}

/** Records only changes observed through the SDK for the current user turn. */
export function observeRelease(
  store: WorkbenchStore,
  transport: ReturnType<typeof createReleaseWorkbenchTransport>,
  messages: readonly ReleaseMessage[],
  subagents: readonly SubagentRun[],
  loading: boolean,
  finishReason: string | undefined,
) {
  const snapshot = store.getSnapshot();
  const { frame } = snapshot;
  if (
    snapshot.status !== 'loading' ||
    !frame ||
    frame.kind === 'user' ||
    !transport.runId
  )
    return;
  const user = frame.messages
    .filter((message) => message.role === 'user')
    .at(-1);
  const start = messages.findIndex((message) => message.id === user?.id);
  if (start < 0) return;
  const replies = messages.slice(start + 1);
  const previous = frame.release;
  const reply = replies.find(
    (message) => message.role === 'assistant',
  )?.content;
  const rows =
    transport.kind === 'tool-grouping'
      ? replies.flatMap((message) =>
          message.role === 'assistant'
            ? orderRows(message.serverToolCalls ?? [])
            : [],
        )
      : [];
  const result: WorkbenchReleaseResult | undefined = rows.length
    ? { kind: 'tool-grouping', rows }
    : transport.kind === 'subagents'
      ? releaseResult(subagents, replies, transport.runId)
      : previous?.kind === 'http-retries' && typeof reply === 'string'
        ? { ...previous, reply }
        : undefined;
  if (!result) return;
  if (JSON.stringify(result) !== JSON.stringify(previous))
    store.record('parsed', result);
  if (!loading && finishReason)
    store.settle(finishReason === 'stop' ? 'complete' : 'error', finishReason);
}
