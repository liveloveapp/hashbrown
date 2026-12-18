import { type AGUIEvent, EventType } from '@ag-ui/core';
import { mapInput } from '../stream/openai-input';
import { historyFromEvents } from './history-from-events';
import { replayOptions } from './replay';

test('the live tool probe requires calls on the first turn and a text response on replay', () => {
  const request = {
    model: 'gpt-6-luna',
    stream: true as const,
    input: [],
    store: false,
  };

  const first = replayOptions(request, 'lookup');
  const replay = replayOptions(request, 'answer');

  expect(first.tool_choice).toBe('required');
  expect(first.parallel_tool_calls).toBe(true);
  expect(replay.tool_choice).toBe('none');
  expect(request).not.toHaveProperty('tool_choice');
});

test('parallel replay preserves call and result IDs even when the reasoning is removed', () => {
  const events: AGUIEvent[] = [
    {
      type: EventType.REASONING_MESSAGE_START,
      messageId: 'rs_1',
      role: 'reasoning',
      metadata: { openai: { itemId: 'rs_1' } },
    },
    {
      type: EventType.REASONING_ENCRYPTED_VALUE,
      subtype: 'message',
      entityId: 'rs_1',
      encryptedValue: 'encrypted',
    },
    { type: EventType.REASONING_MESSAGE_END, messageId: 'rs_1' },
    ...['alpha', 'beta'].flatMap((query): AGUIEvent[] => [
      {
        type: EventType.TOOL_CALL_START,
        toolCallId: query,
        toolCallName: 'lookup',
        metadata: {
          openai: { itemId: 'fc_' + query, reasoningItemIds: ['rs_1'] },
        },
      },
      {
        type: EventType.TOOL_CALL_ARGS,
        toolCallId: query,
        delta: JSON.stringify({ query }),
      },
      { type: EventType.TOOL_CALL_END, toolCallId: query },
    ]),
  ];

  const history = historyFromEvents(
    [],
    'run',
    events,
    ({ id }) => id + ' result',
  );
  const intact = mapInput(history);
  const dropped = mapInput(
    history.filter((message) => message.role !== 'reasoning'),
  );

  const calls = ['alpha', 'beta'].map((query) => ({
    type: 'function_call',
    name: 'lookup',
    arguments: JSON.stringify({ query }),
    call_id: query,
  }));
  const outputs = ['alpha', 'beta'].map((query) => ({
    type: 'function_call_output',
    call_id: query,
    output: query + ' result',
  }));
  expect(intact).toEqual([
    {
      type: 'reasoning',
      id: 'rs_1',
      encrypted_content: 'encrypted',
      summary: [],
    },
    ...calls.map((call) => ({ ...call, id: 'fc_' + call.call_id })),
    ...outputs,
  ]);
  expect(dropped).toEqual([...calls, ...outputs]);
});
