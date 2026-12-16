import { type AGUIEvent, EventType } from '@ag-ui/core';
import {
  type ConversationSnapshot,
  type PendingConversationRecovery,
  type ResumeConversationRecoveryOptions,
  s,
  type Transport,
} from '@hashbrownai/core';
import type { WorkbenchStore } from './workbench';
import { isRecord } from './workbench-capture';
import type { ConversationRecoveryResult } from './workbench-conversation-recovery';
import { workbenchScriptedPrompt } from './workbench-lesson-prompts';
import { createWorkbenchTransport } from './workbench-transport';

const prompt = workbenchScriptedPrompt('conversation-recovery');
const callId = 'label-1041';
const revision = 7;

// The scripted server retained the original call before the tab closed.
const snapshot: ConversationSnapshot = {
  threadId: 'returns-1041',
  messages: [
    { role: 'user', id: 'return-request', content: prompt },
    {
      role: 'assistant',
      id: 'label-request',
      toolCalls: [
        {
          id: callId,
          type: 'function',
          function: {
            name: 'createReturnLabel',
            arguments: '{"orderId":1041}',
          },
        },
      ],
    },
  ],
  pendingBrowserRecovery: {
    protocolVersion: 1,
    serverRevision: revision,
    callIds: [callId],
  },
};

/** Match the retained operation before supplying its existing receipt or an unknown outcome. */
export function settleLabelLookup(
  pending: PendingConversationRecovery,
  unavailable: boolean,
) {
  const [call] = pending.toolCalls;
  if (
    pending.interrupts.length ||
    pending.toolCalls.length !== 1 ||
    pending.serverRevision !== revision ||
    call.id !== callId ||
    call.name !== 'createReturnLabel' ||
    call.arguments.orderId !== 1041
  ) {
    throw new Error('The pending call does not match the original order.');
  }
  const receipt = unavailable ? undefined : { labelId: 'RL-1041' };
  return {
    batchId: pending.id,
    outcomes: [
      receipt
        ? { toolCallId: call.id, status: 'result', value: receipt }
        : { toolCallId: call.id, status: 'unavailable' },
    ],
  } satisfies ResumeConversationRecoveryOptions;
}

interface Observation {
  readonly pending: PendingConversationRecovery | undefined;
  readonly resume: (options: ResumeConversationRecoveryOptions) => void;
  readonly busy: boolean;
  readonly finishReason: string | undefined;
  readonly error: unknown;
}

/** Run one local SDK recovery at a time, exposing the same intermediate evidence to both clients. */
export function createConversationRecoverySession(
  store: WorkbenchStore,
  delayMs = 500,
) {
  let current: ConversationRecoveryResult | undefined;
  let unavailable = false;
  let toolExecutions = 0;
  let waiting = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loading = () => store.getSnapshot().status === 'loading';
  const record = (result: ConversationRecoveryResult) => {
    current = result;
    store.record('parsed', result);
  };
  const stop = () => {
    clearTimeout(timer);
    waiting = false;
    if (loading()) store.settle('cancelled');
  };
  const fail = () => {
    clearTimeout(timer);
    waiting = false;
    store.settle('error');
  };
  const schedule = (stage: ConversationRecoveryResult, advance: () => void) => {
    record(stage);
    timer = setTimeout(() => {
      if (!loading() || current !== stage) return;
      try {
        advance();
      } catch {
        fail();
      }
    }, delayMs);
  };
  const server: Transport = {
    name: 'scripted-recovery',
    async send({ input, signal }) {
      const { threadId, runId, messages } = input;
      const result = messages.at(-1);
      if (
        !loading() ||
        current?.phase !== 'checked' ||
        toolExecutions ||
        threadId !== snapshot.threadId ||
        result?.role !== 'tool' ||
        typeof result.content !== 'string' ||
        result.toolCallId !== callId
      ) {
        throw new Error(
          'Expected one recovery continuation for the original label.',
        );
      }
      const extension = input.forwardedProps?.hashbrown;
      const recovery = isRecord(extension) ? extension['recovery'] : undefined;
      if (
        !isRecord(recovery) ||
        recovery['version'] !== 1 ||
        recovery['serverRevision'] !== revision ||
        !Array.isArray(recovery['outcomes']) ||
        recovery['outcomes'].length !== 1 ||
        recovery['outcomes'][0]?.toolCallId !== callId ||
        recovery['outcomes'][0]?.status !== current.outcome
      ) {
        throw new Error(
          'The recovery request does not match the retained batch.',
        );
      }
      const value = JSON.parse(result.content);
      if (
        current.outcome === 'result'
          ? value.labelId !== current.labelId
          : value.hashbrownRecovery?.effect !== 'unknown'
      ) {
        throw new Error(
          'The supplied outcome does not match the carrier lookup.',
        );
      }
      store.record('source', { source: 'scripted' });
      record({ ...current, phase: 'resuming' });
      return {
        events: (async function* (): AsyncGenerator<AGUIEvent> {
          yield { type: EventType.RUN_STARTED, threadId, runId };
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          if (signal.aborted) return;
          yield {
            type: EventType.RUN_FINISHED,
            threadId,
            runId,
            metadata: { hashbrown: { finishReason: 'stop' } },
          };
        })(),
      };
    },
  };
  const configuration = {
    system: '',
    tools: [
      {
        name: 'createReturnLabel',
        description: 'Create a carrier return label for this order',
        schema: s.object('Order', { orderId: s.number('Order number') }),
        handler: async () => {
          toolExecutions++;
          throw new Error('Recovery must never execute the original tool.');
        },
      },
    ],
    transport: createWorkbenchTransport(
      store,
      server,
      'scripted:conversation-recovery',
      { source: 'scripted' },
    ),
  };
  const restore = (
    missing: boolean,
    apply: (value: ConversationSnapshot) => void,
  ) => {
    if (loading()) return;
    clearTimeout(timer);
    current = undefined;
    waiting = true;
    unavailable = missing;
    store.send(prompt);
    try {
      apply(snapshot);
    } catch {
      fail();
    }
  };
  const observe = ({
    pending,
    busy,
    resume,
    finishReason,
    error,
  }: Observation) => {
    if (!loading()) return;
    if (error || toolExecutions) return fail();
    if (waiting && pending) {
      waiting = false;
      const result: ConversationRecoveryResult = {
        kind: 'conversation-recovery',
        phase: 'pending',
        toolCallId: pending.toolCalls[0]?.id,
        serverRevision: pending.serverRevision,
        toolExecutions,
        outcome: 'pending',
        labelId: null,
      };
      schedule(result, () => {
        const settlement = settleLabelLookup(pending, unavailable);
        const outcome = settlement.outcomes[0];
        schedule(
          {
            ...result,
            phase: 'checked',
            outcome: outcome.status,
            labelId: outcome.status === 'result' ? outcome.value.labelId : null,
          },
          () => resume(settlement),
        );
      });
    }
    if (current?.phase === 'resuming' && !pending && !busy && finishReason) {
      if (finishReason !== 'stop') return fail();
      record({ ...current, phase: 'complete', toolExecutions });
      store.settle('complete', 'stop');
    }
  };
  return { configuration, restore, observe, stop };
}
