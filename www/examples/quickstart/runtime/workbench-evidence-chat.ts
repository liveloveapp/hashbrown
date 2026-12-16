import { type AGUIEvent, EventType } from '@ag-ui/core';
import type { Chat, Transport } from '@hashbrownai/core';
import type { WorkbenchStore } from './workbench';
import type {
  ProviderCodeExecutionResult,
  SourcesAttributionResult,
} from './workbench-evidence-result';
import { createWorkbenchTransport } from './workbench-transport';

/** A scripted wire sequence and the projection of the SDK messages it produces. */
export interface EvidenceLesson {
  readonly kind: 'sources-attribution' | 'provider-code-execution';
  readonly batches: (runId: string) => readonly (readonly AGUIEvent[])[];
  readonly project: (
    messages: readonly Chat.AnyMessage[],
  ) => SourcesAttributionResult | ProviderCodeExecutionResult | undefined;
}

/** Deliver annotated answer frames through the chat SDK's normal transport contract. */
export function annotatedAnswer(
  messageId: string,
  delta: string,
  annotations: Record<string, unknown>,
): AGUIEvent[] {
  return [
    { type: EventType.TEXT_MESSAGE_START, messageId, role: 'assistant' },
    { type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta },
    {
      type: EventType.TEXT_MESSAGE_END,
      messageId,
      metadata: { 'b4.answer': { v: 1, ...annotations } },
    },
  ];
}

/** Stream local AG-UI events without loading a provider, evaluating code or issuing HTTP requests. */
export function createEvidenceTransport(
  store: WorkbenchStore,
  batches: EvidenceLesson['batches'],
): Transport {
  const transport: Transport = {
    name: 'scripted-ag-ui',
    async send({ input: { threadId, runId }, signal }) {
      store.record('source', { source: 'scripted' });
      async function* events(): AsyncIterable<AGUIEvent> {
        if (signal.aborted) return;
        yield { type: EventType.RUN_STARTED, threadId, runId };
        for (const batch of batches(runId)) {
          if (signal.aborted) return;
          await new Promise((resolve) => setTimeout(resolve, 320));
          for (const event of batch) {
            if (signal.aborted) return;
            yield event;
          }
        }
        if (!signal.aborted)
          yield {
            type: EventType.RUN_FINISHED,
            threadId,
            runId,
            metadata: { hashbrown: { finishReason: 'stop' } },
          };
      }
      return { events: events() };
    },
  };
  return createWorkbenchTransport(store, transport, 'scripted:ag-ui', {
    source: 'scripted',
  });
}

/** Reject stale SDK notifications and record only projections that changed during this run. */
export function observeEvidence(
  store: WorkbenchStore,
  project: EvidenceLesson['project'],
  messages: readonly Chat.AnyMessage[],
  loading: boolean,
  finishReason: string | undefined,
) {
  const { frame, status } = store.getSnapshot();
  if (status !== 'loading' || !frame || frame.kind === 'user') return;
  const user = frame.messages.filter((m) => m.role === 'user').at(-1);
  if (!user || messages.filter((m) => m.role === 'user').at(-1)?.id !== user.id)
    return;
  const result = project(messages);
  if (result && JSON.stringify(result) !== JSON.stringify(frame.release))
    store.record('parsed', result);
  if (!loading && finishReason) {
    if (finishReason === 'stop' && result) store.settle('complete', 'stop');
    else store.settle('error', finishReason);
  }
}
