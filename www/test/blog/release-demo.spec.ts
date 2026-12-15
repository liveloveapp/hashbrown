import { EventType } from '@ag-ui/core';
import { expect, test } from 'vitest';
import { createReleaseDemoTransport } from '../../src/components/elements/release-demo-transport';

async function collect<T>(events: AsyncIterable<T>) {
  const result: T[] = [];
  for await (const event of events) result.push(event);
  return result;
}

const input = {
  threadId: 'demo',
  runId: 'demo-run',
  messages: [],
  tools: [],
  context: [],
  forwardedProps: {},
  state: {},
};

const request = {
  input,
  signal: new AbortController().signal,
  attempt: 1,
  maxAttempts: 1,
  requestId: input.runId,
};

test('the retry demo sends the same run again after a 429 and streams a reply', async () => {
  const attempts: number[] = [];
  const transport = createReleaseDemoTransport('http-retries', (status) =>
    attempts.push(status),
  );

  const response = await transport.send(request);
  const events = await collect(response.events);

  expect(attempts).toEqual([429, 200]);
  expect(events).toContainEqual(
    expect.objectContaining({ type: EventType.TEXT_MESSAGE_CONTENT }),
  );
  expect(events.at(-1)).toMatchObject({
    type: EventType.RUN_FINISHED,
    runId: input.runId,
  });
});

test('the subagents demo streams overlapping child runs with separately attributed replies', async () => {
  const transport = createReleaseDemoTransport('subagents', () => undefined);

  const response = await transport.send(request);
  const events = await collect(response.events);

  const lifecycle = events.filter(
    ({ type }) =>
      type === EventType.SUBAGENT_STARTED ||
      type === EventType.SUBAGENT_FINISHED,
  );
  expect(lifecycle.map(({ type }) => type)).toEqual([
    EventType.SUBAGENT_STARTED,
    EventType.SUBAGENT_STARTED,
    EventType.SUBAGENT_FINISHED,
    EventType.SUBAGENT_FINISHED,
  ]);
  const replies = events.filter(
    ({ type }) => type === EventType.TEXT_MESSAGE_START,
  );
  expect(replies).toEqual(
    ['research', 'review'].map((name) =>
      expect.objectContaining({ subagentRunId: input.runId + '-' + name }),
    ),
  );
});
