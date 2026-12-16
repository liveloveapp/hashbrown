import { type AGUIEvent, EventType } from '@ag-ui/core';
import { type } from 'arktype';
import { z } from 'zod';
import { createChatRuntime } from './chat-runtime';
import { s } from './schema';
import { Chat } from './models';
import type { TransportRequest } from './transport';

const start = '2026-12-17T09:00:00-08:00';
const original = JSON.stringify({ start });

/** Run a tool turn and retain its continuation request for replay assertions. */
function fixture(schema: s.SchemaInput, args = original) {
  const requests: TransportRequest[] = [];
  const handler = jest.fn(async (value: unknown, signal: AbortSignal) => {
    signal.throwIfAborted();
    return 'available';
  });
  const tool = {
    name: 'check',
    description: 'Read availability',
    schema,
    handler,
  };
  const runtime = createChatRuntime({
    system: 'test',
    threadId: 'calendar',
    debounce: 0,
    tools: [tool],
    transport: {
      name: 'tool-validation',
      send: async (request) => {
        requests.push(request);
        const first = requests.length === 1;
        return {
          events: (async function* (): AsyncIterable<AGUIEvent> {
            const ids = {
              threadId: request.input.threadId,
              runId: request.input.runId,
            };
            yield { type: EventType.RUN_STARTED, ...ids };
            if (first) {
              yield {
                type: EventType.TOOL_CALL_START,
                toolCallId: 'check-1',
                toolCallName: 'check',
                parentMessageId: 'requested',
              };
              yield {
                type: EventType.TOOL_CALL_ARGS,
                toolCallId: 'check-1',
                delta: args.slice(0, 8),
              };
              yield {
                type: EventType.TOOL_CALL_ARGS,
                toolCallId: 'check-1',
                delta: args.slice(8),
              };
              yield { type: EventType.TOOL_CALL_END, toolCallId: 'check-1' };
            } else {
              yield {
                type: EventType.TEXT_MESSAGE_START,
                messageId: 'answer',
                role: 'assistant',
              };
              yield {
                type: EventType.TEXT_MESSAGE_CONTENT,
                messageId: 'answer',
                delta: 'Complete',
              };
              yield { type: EventType.TEXT_MESSAGE_END, messageId: 'answer' };
            }
            yield { type: EventType.RUN_FINISHED, ...ids };
          })(),
        };
      },
    },
  });
  const stop = runtime.start();
  /** Send the request and wait until the follow-up answer settles. */
  async function run() {
    runtime.sendMessage({ role: 'user', content: 'Check availability' });
    for (let i = 0; i < 500; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      if (!runtime.isLoading()) break;
    }
    expect(runtime.error()).toBeUndefined();
    expect(requests).toHaveLength(2);
    return requests[1].input.messages;
  }
  const call = () =>
    runtime
      .messages()
      .flatMap((m) => (m.role === 'assistant' ? m.toolCalls : []))[0];
  return { handler, run, call, requests, runtime, stop, tool };
}

test('validates the original tool JSON once, passes a Date to the handler and replays the unchanged timestamp', async () => {
  const transform = jest.fn((value: string) => new Date(value));
  const schema = z.strictObject({ start: z.string().transform(transform) });
  const f = fixture(schema);

  try {
    const history = await f.run();

    expect(transform).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledWith(
      { start: new Date(start) },
      expect.any(AbortSignal),
    );
    expect(f.call()).toMatchObject({
      args: { start },
      status: 'done',
      result: { status: 'fulfilled', value: 'available' },
    });
    expect(history.find((m) => m.role === 'assistant')).toMatchObject({
      toolCalls: [{ function: { arguments: original } }],
    });
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      content: 'available',
    });
    const system = history.find((m) => m.role === 'system');
    f.runtime.restoreConversation(
      {
        threadId: 'calendar',
        messages: history,
        configuredSystemMessageId: system?.id,
      },
      { expectedRevision: f.runtime.recovery().revision },
    );
    expect(f.call()?.args).toEqual({ start });
    expect(transform).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledTimes(1);
    expect(f.requests).toHaveLength(2);
  } finally {
    f.stop();
  }
});

test('nested Skillet validation keeps issues local and sends a safe rejection for model continuation', async () => {
  const schema = s.object('Check', {
    start: s.custom({
      schema: s.string('Time'),
      validate: async (_, ctx) =>
        ctx.addIssue({ message: 'private calendar detail' }),
    }),
  });
  const f = fixture(schema);

  try {
    const history = await f.run();

    expect(f.handler).not.toHaveBeenCalled();
    expect(f.call()).toMatchObject({
      args: { start },
      status: 'done',
      result: {
        status: 'rejected',
        reason: {
          issues: [{ path: ['start'], message: 'private calendar detail' }],
        },
      },
    });
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      content: 'Invalid tool arguments.',
      error: 'Invalid tool arguments.',
    });
    const call = f.call();
    expect(
      call?.status === 'done' &&
        call.result.status === 'rejected' &&
        call.result.reason,
    ).toBeInstanceOf(Chat.ToolValidationError);
    expect(JSON.stringify(history)).not.toContain('private calendar detail');
    expect(history.find((m) => m.role === 'assistant')).toMatchObject({
      toolCalls: [{ function: { arguments: original } }],
    });
  } finally {
    f.stop();
  }
});

test('ArkType refinements reject a complete but invalid order code before execution', async () => {
  const schema = type({ '+': 'reject', code: /^HB-[0-9]+$/ });
  const f = fixture(schema, '{"code":"42"}');

  try {
    const history = await f.run();

    expect(f.handler).not.toHaveBeenCalled();
    expect(f.call()).toMatchObject({
      status: 'done',
      result: { status: 'rejected', reason: { issues: [{ path: ['code'] }] } },
    });
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      error: 'Invalid tool arguments.',
    });
  } finally {
    f.stop();
  }
});

test('a throwing validator never forwards exception details to the model', async () => {
  const schema = z.strictObject({
    start: z.string().transform(() => {
      throw new Error('private service details');
    }),
  });
  const f = fixture(schema);

  try {
    const history = await f.run();

    expect(f.handler).not.toHaveBeenCalled();
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      error: 'Invalid tool arguments.',
    });
    expect(JSON.stringify(history)).not.toContain('private service details');
  } finally {
    f.stop();
  }
});

test('local failures preserve invalid JSON fields and do not leak issues on replay', async () => {
  const schema = s.object('Check', { start: s.string('Start') });
  const f = fixture(schema, '{"start":42}');

  try {
    const history = await f.run();

    expect(f.handler).not.toHaveBeenCalled();
    expect(f.call()).toMatchObject({
      args: { start: 42 },
      status: 'done',
      result: { status: 'rejected', reason: { issues: [{ path: ['start'] }] } },
    });
    expect(history.find((m) => m.role === 'tool')).toMatchObject({
      error: 'Invalid tool arguments.',
    });
  } finally {
    f.stop();
  }
});

test('calls an asynchronous Standard Schema validator once per tool execution', async () => {
  const shape = z.strictObject({ start: z.string() });
  const validate = jest.fn(async (json: unknown) => ({
    value: { start: new Date(shape.parse(json).start) },
  }));
  const f = fixture({ '~standard': { ...shape['~standard'], validate } });

  try {
    await f.run();

    expect(validate).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledWith(
      { start: new Date(start) },
      expect.any(AbortSignal),
    );
  } finally {
    f.stop();
  }
});

test('completed calls keep invalid fields that are missing from the streaming projection', async () => {
  const schema = s.streaming.object('Time', {
    start: s.streaming.string('Start'),
  });
  const json = { start: 'tomorrow', unexpected: true };
  const f = fixture(schema, JSON.stringify(json));

  try {
    await f.run();

    expect(f.call()?.args).toEqual(json);
    expect(f.handler).not.toHaveBeenCalled();
  } finally {
    f.stop();
  }
});

test('an input converter alone checks the input shape without requesting an output schema', async () => {
  const output = jest.fn(() => ({ type: 'number' }));
  const schema: s.StandardJSONSchemaV1<{ start: string }, number> = {
    '~standard': {
      version: 1,
      vendor: 'test',
      jsonSchema: {
        input: () => ({
          type: 'object',
          properties: { start: { type: 'string' } },
          required: ['start'],
          additionalProperties: false,
        }),
        output,
      },
    },
  };
  const valid = fixture(schema);
  const invalid = fixture(schema, '{"start":42}');

  try {
    await valid.run();
    await invalid.run();

    expect(output).not.toHaveBeenCalled();
    expect(valid.handler).toHaveBeenCalledWith(
      { start },
      expect.any(AbortSignal),
    );
    expect(invalid.handler).not.toHaveBeenCalled();
  } finally {
    valid.stop();
    invalid.stop();
  }
});

test('a validator that edits its input cannot alter the recorded arguments or the next request', async () => {
  const shape = z.strictObject({ start: z.string() });
  const schema = {
    '~standard': {
      ...shape['~standard'],
      validate: (input: unknown) => {
        // Simulate an external validator that normalizes its input in place.
        return { value: Object.assign(input as object, { start: 'changed' }) };
      },
    },
  };
  const f = fixture(schema);

  try {
    const history = await f.run();

    expect(f.handler).toHaveBeenCalledWith(
      { start: 'changed' },
      expect.any(AbortSignal),
    );
    expect(f.call()?.args).toEqual({ start });
    expect(history.find((m) => m.role === 'assistant')).toMatchObject({
      toolCalls: [{ function: { arguments: original } }],
    });
  } finally {
    f.stop();
  }
});

test('U06 union validation invokes the tool once and only replays original JSON', async () => {
  const first = jest.fn();
  const second = jest.fn((input: string) => new Date(input));
  const shape = s.anyOf([
    s.custom({
      schema: s.string('Name'),
      validate: (_, ctx) => {
        first();
        ctx.addIssue({ message: 'wrong ID' });
      },
    }),
    s.custom({ schema: s.string('Start'), transform: second }),
  ]);
  const f = fixture(s.object('Request', { start: shape }));

  try {
    const history = await f.run();
    f.runtime.restoreConversation(
      {
        threadId: 'calendar',
        messages: history,
        configuredSystemMessageId: history.find((m) => m.role === 'system')?.id,
      },
      { expectedRevision: f.runtime.recovery().revision },
    );

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledTimes(1);
    expect(f.handler).toHaveBeenCalledWith(
      { start: new Date(start) },
      expect.any(AbortSignal),
    );
    expect(f.call()?.args).toEqual({ start });
    expect(history.find((m) => m.role === 'assistant')).toMatchObject({
      toolCalls: [{ function: { arguments: original } }],
    });
  } finally {
    f.stop();
  }
});
