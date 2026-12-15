import { type AGUIEvent, EventType } from '@ag-ui/core';
import { HttpTransport, type Transport } from '@hashbrownai/core';

/** The two interactive examples in the 0.9 release article. */
export type ReleaseDemoKind = 'subagents' | 'http-retries';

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

function subagentEvents(runId: string): AGUIEvent[][] {
  const research = runId + '-research';
  const review = runId + '-review';
  return [
    [
      {
        type: EventType.SUBAGENT_STARTED,
        subagentRunId: research,
        name: 'Research',
      },
      {
        type: EventType.SUBAGENT_STARTED,
        subagentRunId: review,
        name: 'Review',
      },
    ],
    [
      ...reply(research + '-reply', 'The return window is 30 days.', research),
      { type: EventType.SUBAGENT_FINISHED, subagentRunId: research },
    ],
    [
      ...reply(
        review + '-reply',
        'The policy also requires a receipt.',
        review,
      ),
      { type: EventType.SUBAGENT_FINISHED, subagentRunId: review },
    ],
  ];
}

function eventResponse(batches: AGUIEvent[][]): Response {
  const encoder = new TextEncoder();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const batch = batches.shift();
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
): Transport {
  return {
    name: 'release-demo',
    send(request) {
      let firstAttempt = true;
      const { threadId, runId } = request.input;
      const transport = new HttpTransport({
        retry:
          kind === 'http-retries'
            ? {
                maxRetries: 1,
                maxElapsedMs: 5_000,
                delayMs: 750,
                shouldRetry: ({ status }) => status === 429,
              }
            : undefined,
        fetchImpl: async () => {
          if (kind === 'http-retries' && firstAttempt) {
            firstAttempt = false;
            onResponse(429);
            return new Response('Try again shortly.', { status: 429 });
          }
          onResponse(200);
          return eventResponse([
            [{ type: EventType.RUN_STARTED, threadId, runId }],
            ...(kind === 'subagents'
              ? subagentEvents(runId)
              : [
                  reply(
                    runId + '-reply',
                    'The request succeeded after one automatic retry.',
                  ),
                ]),
            [{ type: EventType.RUN_FINISHED, threadId, runId }],
          ]);
        },
      });
      return transport.send(request);
    },
  };
}
