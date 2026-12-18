import { z } from 'zod';
import { type AGUIEvent, EventType } from '@ag-ui/core';
import { s, type TransportRequest } from '@hashbrownai/core';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { HashbrownContext, HashbrownProvider } from '../hashbrown-provider';
import { useChat } from './use-chat';
import { useStructuredChat } from './use-structured-chat';
import { useStructuredCompletion } from './use-structured-completion';

const timestamp = '2026-12-17T09:00:00-08:00';
function transport(
  pause: Promise<void> = Promise.resolve(),
  finishReason = 'stop',
) {
  const requests: TransportRequest[] = [];
  return {
    name: 'structured-answers',
    requests,
    async send(request: TransportRequest) {
      const messageId = 'answer-' + requests.push(request);
      const ids = {
        threadId: request.input.threadId,
        runId: request.input.runId,
      };
      return {
        events: (async function* (): AsyncGenerator<AGUIEvent> {
          yield { type: EventType.RUN_STARTED, ...ids };
          yield {
            type: EventType.TEXT_MESSAGE_START,
            messageId,
            role: 'assistant',
          };
          yield {
            type: EventType.TEXT_MESSAGE_CONTENT,
            messageId,
            delta: '{"agenda":"Design',
          };
          await pause;
          yield {
            type: EventType.TEXT_MESSAGE_CONTENT,
            messageId,
            delta: ' review","start":"' + timestamp + '"}',
          };
          yield { type: EventType.TEXT_MESSAGE_END, messageId };
          yield {
            type: EventType.RUN_FINISHED,
            ...ids,
            metadata: { hashbrown: { finishReason } },
            result: { provider: 'done' },
          };
        })(),
      };
    },
  };
}
const meeting = s.streaming.object('Meeting', {
  agenda: s.streaming.string('Agenda'),
  start: s.dateTime('Starts'),
});

function wrapper({ children }: { children: ReactNode }) {
  return <HashbrownProvider url="/chat">{children}</HashbrownProvider>;
}

test('chat hooks detach from a replaced provider collector and attach to its successor', () => {
  const detach = vi.fn();
  const nextDetach = vi.fn();
  const first = { attach: vi.fn(() => detach), dispose: vi.fn() };
  const second = { attach: vi.fn(() => nextDetach), dispose: vi.fn() };
  let collector = first;
  const transport = { name: 'test', send: vi.fn() };
  const schema = s.string('Answer');
  const { rerender, unmount } = renderHook(
    () => ({
      chat: useChat({ system: 'test' }),
      structured: useStructuredChat({ system: 'test', schema }),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <HashbrownContext.Provider
          value={{
            collector,
            transport,
            decisionTransport: vi.fn(),
            collectionEnabled: () => true,
          }}
        >
          {children}
        </HashbrownContext.Provider>
      ),
    },
  );

  collector = second;
  rerender();
  rerender();
  unmount();

  expect(first.attach).toHaveBeenCalledTimes(2);
  expect(detach).toHaveBeenCalledTimes(2);
  expect(second.attach).toHaveBeenCalledTimes(2);
  expect(nextDetach).toHaveBeenCalledTimes(2);
});

test('chat previews partial JSON, keeps the timestamp on replay and returns the validated Date', async () => {
  const gate = Promise.withResolvers<void>();
  const api = transport(gate.promise);
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema: meeting,
        system: 'test',
        debounceTime: 0,
        transport: api,
      }),
    { wrapper },
  );

  act(() => result.current.sendMessage({ role: 'user', content: 'meeting' }));
  await waitFor(() =>
    expect(result.current.preview).toEqual({ agenda: 'Design' }),
  );
  expect(result.current.json).toBeUndefined();
  expect(result.current.result).toBeUndefined();
  gate.resolve();
  await waitFor(() => expect(result.current.validation.status).toBe('valid'));

  const answer = result.current.lastAssistantMessage;
  expect(answer).not.toHaveProperty('content');
  expect(answer?.result).toBe(result.current.result);
  expect(answer?.json?.start).toBe(timestamp);
  expect(answer?.result?.start).toEqual(new Date(timestamp));
  expect(result.current.lastRunResult).toEqual({ provider: 'done' });
  act(() => result.current.sendMessage({ role: 'user', content: 'again' }));
  await waitFor(() => expect(api.requests).toHaveLength(2));
  expect(
    api.requests[1].input.messages.find((m) => m.role === 'assistant')?.content,
  ).toContain(timestamp);
  await waitFor(() =>
    expect(result.current.lastAssistantMessage?.id).toBe('answer-2'),
  );
  expect(result.current.messages.find((m) => m.role === 'assistant')).toBe(
    answer,
  );
});

test('completion captures each validator and separates loading from model work', async () => {
  const gate = Promise.withResolvers<void>();
  const api = transport();
  const transform = vi.fn(async (label: string) => {
    await gate.promise;
    return label;
  });
  const { result, rerender } = renderHook(
    ({ label }) =>
      useStructuredCompletion({
        input: label,
        system: 'test',
        schema: s.custom({
          schema: meeting,
          transform: () => transform(label),
        }),
        transport: api,
        debounceTime: 0,
      }),
    { initialProps: { label: 'first' }, wrapper },
  );

  await waitFor(() =>
    expect(result.current.validation.status).toBe('validating'),
  );
  expect(result.current.isLoading).toBe(true);
  expect(result.current.isGenerating).toBe(false);
  expect(result.current.json?.start).toBe(timestamp);
  rerender({ label: 'second' });
  await waitFor(() => expect(transform).toHaveBeenCalledTimes(2));
  gate.resolve();

  await waitFor(() => expect(result.current.result).toBe('second'));
  expect(result.current.isLoading).toBe(false);
  expect(result.current).not.toHaveProperty('output');
});

test('length never validates a closed document', async () => {
  const api = transport(undefined, 'length');
  const validate = vi.fn();
  const schema = s.custom({ schema: meeting, validate });
  const { result } = renderHook(
    () =>
      useStructuredCompletion({
        input: 'hello',
        schema,
        system: 'test',
        debounceTime: 0,
        transport: api,
      }),
    { wrapper },
  );

  await waitFor(() =>
    expect(result.current.lastRunFinishReason).toBe('length'),
  );

  expect(result.current.preview?.start).toBe(timestamp);
  expect(result.current.validation.status).toBe('idle');
  expect(result.current.json).toBeUndefined();
  expect(validate).not.toHaveBeenCalled();
});

test('completed history waits for manual validation and coalesces repeated requests', async () => {
  const api = transport();
  const transform = vi.fn((value: string) => new Date(value));
  const schema = s.custom({ schema: s.string('Time'), transform });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        transport: api,
        messages: [
          { id: 'saved', role: 'assistant', toolCalls: [], content: timestamp },
        ],
      }),
    { wrapper },
  );

  await waitFor(() => expect(result.current.json).toBe(timestamp));
  expect(result.current.validation.status).toBe('idle');
  expect(transform).not.toHaveBeenCalled();
  await act(async () => {
    await Promise.all([
      result.current.validateMessage('saved'),
      result.current.validateMessage('saved'),
    ]);
  });

  expect(transform).toHaveBeenCalledTimes(1);
  expect(result.current.result).toEqual(new Date(timestamp));
  expect(api.requests).toHaveLength(0);
});

test('stopping during validation retains JSON and ignores late application results', async () => {
  const deferred = Promise.withResolvers<void>();
  const api = transport();
  const schema = s.custom({
    schema: meeting,
    validate: () => deferred.promise,
  });
  const { result } = renderHook(
    () =>
      useStructuredCompletion({
        input: 'a',
        schema,
        system: 'test',
        debounceTime: 0,
        transport: api,
      }),
    { wrapper },
  );

  await waitFor(() =>
    expect(result.current.validation.status).toBe('validating'),
  );
  act(() => result.current.stop());
  await act(async () => deferred.resolve());

  expect(result.current.isLoading).toBe(false);
  expect(result.current.validation.status).toBe('idle');
  expect(result.current.json?.start).toBe(timestamp);
  expect(result.current.result).toBeUndefined();
});

test('changing an inline transform during a request only affects the next request', async () => {
  const gate = Promise.withResolvers<void>();
  const api = transport(gate.promise);
  const { result, rerender } = renderHook(
    ({ label }) =>
      useStructuredChat({
        schema: s.custom({ schema: meeting, transform: () => label }),
        system: 'test',
        transport: api,
        debounceTime: 0,
      }),
    { initialProps: { label: 'first' }, wrapper },
  );

  act(() => result.current.sendMessage({ role: 'user', content: 'one' }));
  await waitFor(() => expect(result.current.preview?.agenda).toBe('Design'));
  rerender({ label: 'second' });
  gate.resolve();
  await waitFor(() => expect(result.current.result).toBe('first'));
  act(() => result.current.sendMessage({ role: 'user', content: 'two' }));

  await waitFor(() => expect(result.current.result).toBe('second'));
  expect(api.requests).toHaveLength(2);
});

test('a directly supplied Zod schema uses its input shape and transforms only once', async () => {
  const transform = vi.fn((text: string) => new Date(text));
  const schema = z.strictObject({
    agenda: z.string(),
    start: z.string().transform(transform),
  });
  const api = transport();
  const { result } = renderHook(
    () =>
      useStructuredCompletion({
        input: 'a',
        schema,
        system: 'test',
        transport: api,
        debounceTime: 0,
      }),
    { wrapper },
  );

  await waitFor(() => expect(result.current.validation.status).toBe('valid'));

  expect(result.current.result?.start).toEqual(new Date(timestamp));
  expect(result.current.json?.start).toBe(timestamp);
  expect(transform).toHaveBeenCalledTimes(1);
});

test('a thrown validator error cannot poison a later turn', async () => {
  const api = transport();
  const validate = vi
    .fn()
    .mockRejectedValueOnce(new Error('calendar offline'))
    .mockResolvedValue(undefined);
  const schema = s.custom({ schema: meeting, validate });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        transport: api,
        debounceTime: 0,
      }),
    { wrapper },
  );

  act(() => result.current.sendMessage({ role: 'user', content: 'one' }));
  await waitFor(() =>
    expect(result.current.error?.message).toBe('calendar offline'),
  );
  act(() => result.current.sendMessage({ role: 'user', content: 'two' }));

  await waitFor(() => expect(result.current.validation.status).toBe('valid'));
  expect(result.current.error).toBeUndefined();
  expect(api.requests).toHaveLength(2);
});

test('reload keeps earlier answers and replays their JSON without transforming them again', async () => {
  const api = transport();
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema: meeting,
        system: 'test',
        debounceTime: 0,
        transport: api,
      }),
    { wrapper },
  );
  act(() => result.current.sendMessage({ role: 'user', content: 'first' }));
  await waitFor(() => expect(result.current.validation.status).toBe('valid'));
  const first = result.current.result;
  act(() => result.current.sendMessage({ role: 'user', content: 'second' }));
  await waitFor(() =>
    expect(result.current.lastAssistantMessage?.id).toBe('answer-2'),
  );

  act(() => result.current.reload());
  await waitFor(() =>
    expect(result.current.lastAssistantMessage?.id).toBe('answer-3'),
  );

  expect(
    api.requests[2].input.messages.find((m) => m.role === 'assistant')?.content,
  ).toContain(timestamp);
  expect(
    result.current.messages.find((m) => m.role === 'assistant')?.result,
  ).toBe(first);
  expect(result.current.result?.start).toEqual(new Date(timestamp));
});

test('a restored message can be validated immediately and its projected fields cannot be replayed as input', async () => {
  const api = transport();
  const transform = vi.fn((value: string) => new Date(value));
  const schema = s.custom({ schema: s.string('Time'), transform });
  const { result } = renderHook(
    () => useStructuredChat({ schema, system: 'test', transport: api }),
    { wrapper },
  );

  await act(async () => {
    result.current.setMessages([
      { id: 'saved', role: 'assistant', toolCalls: [], content: timestamp },
    ]);
    await result.current.validateMessage('saved');
  });

  expect(transform).toHaveBeenCalledTimes(1);
  expect(result.current.result).toEqual(new Date(timestamp));
  const saved = result.current.lastAssistantMessage;
  if (!saved) throw new Error('Missing restored answer');
  // @ts-expect-error Projected assistant answers must be mapped back to JSON.
  expect(() => result.current.setMessages([saved])).toThrow(
    'assistant history',
  );
});

test('reload removes the last assistant and trailing activities without mutating history', async () => {
  const api = transport();
  const messages = [
    { id: 'user-1', role: 'user' as const, content: 'Summarize this' },
    {
      id: 'assistant-1',
      role: 'assistant' as const,
      content: { agenda: 'Design', start: timestamp },
      toolCalls: [],
    },
    {
      id: 'activity-1',
      role: 'activity' as const,
      activityType: 'progress',
      content: { step: 'done' },
      links: { assistantMessageId: 'assistant-1' },
    },
  ];
  const original = structuredClone(messages);
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema: meeting,
        system: 'test',
        messages,
        transport: api,
        debounceTime: 0,
      }),
    { wrapper },
  );

  act(() => expect(result.current.reload()).toBe(true));
  await waitFor(() => expect(result.current.validation.status).toBe('valid'));

  expect(api.requests).toHaveLength(1);
  expect(
    api.requests[0].input.messages.filter((m) => m.role !== 'system'),
  ).toMatchObject([messages[0]]);
  expect(messages).toEqual(original);
});

const savedMeeting = { agenda: ' Design ', start: timestamp };
const savedAnswer = {
  id: 'saved',
  role: 'assistant' as const,
  content: savedMeeting,
  toolCalls: [],
};
const retained = {
  threadId: 'retained',
  configuredSystemMessageId: 'system',
  messages: [
    { id: 'system', role: 'system' as const, content: 'test' },
    { id: 'request', role: 'user' as const, content: 'Plan a meeting' },
    {
      id: 'saved',
      role: 'assistant' as const,
      content: JSON.stringify(savedMeeting),
    },
  ],
};

test('a pending historical check belongs to one schema even when the JSON shape stays the same', async () => {
  const api = transport();
  const gate = Promise.withResolvers<void>();
  const first = vi.fn(async () => {
    await gate.promise;
    return 'old';
  });
  const second = vi.fn(async () => 'new');
  const oldSchema = s.custom({ schema: meeting, transform: first });
  const newSchema = s.custom({ schema: meeting, transform: second });
  const { result, rerender } = renderHook(
    ({ schema }) =>
      useStructuredChat({
        schema,
        system: 'test',
        messages: [savedAnswer],
        transport: api,
      }),
    { initialProps: { schema: oldSchema }, wrapper },
  );

  let pending!: Promise<void>;
  act(() => {
    pending = result.current.validateMessage('saved');
  });
  await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
  rerender({ schema: newSchema });
  let replacement!: Promise<void>;
  act(() => {
    replacement = result.current.validateMessage('saved');
  });
  await act(async () => {
    gate.resolve();
    await Promise.all([pending, replacement]);
  });

  expect(second).toHaveBeenCalledTimes(1);
  expect(result.current.result).toBe('new');
  expect(api.requests).toHaveLength(0);
});

test('restores automatic tags and dates only for accepted history and preserves the original timestamp', async () => {
  const api = transport();
  const tag = vi.fn((text: string) => text.trim().toLowerCase());
  const schema = s.object('Meeting', {
    agenda: s.custom({
      schema: s.string('Agenda'),
      transform: tag,
      restore: 'automatic',
    }),
    start: s.dateTime('Starts'),
  });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        messages: [savedAnswer],
        transport: api,
      }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.result?.start).toEqual(new Date(timestamp)),
  );
  act(() => result.current.setMessages([savedAnswer]));
  await waitFor(() => expect(tag).toHaveBeenCalledTimes(2));
  const expectedRevision = result.current.recovery.revision;

  expect(() =>
    result.current.restoreConversation(retained, {
      expectedRevision: expectedRevision + 1,
    }),
  ).toThrow(/revision/i);
  expect(() =>
    result.current.restoreConversation(
      { ...retained, configuredSystemMessageId: 'untrusted' },
      { expectedRevision },
    ),
  ).toThrow(/provenance/i);
  expect(tag).toHaveBeenCalledTimes(2);
  act(() => result.current.restoreConversation(retained, { expectedRevision }));
  await waitFor(() => expect(result.current.result?.agenda).toBe('design'));

  expect(tag).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(result.current.json)).toBe(
    retained.messages[2].content,
  );
  expect(result.current.result?.start).toEqual(new Date(timestamp));
  expect(api.requests).toHaveLength(0);
});

test('Zod history stays idle and rechecking an older answer cannot replace the current one', async () => {
  const api = transport();
  const convert = vi.fn((text: string) => new Date(text));
  const schema = z.strictObject({
    agenda: z.string(),
    start: z.string().transform(convert),
  });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        messages: [savedAnswer],
        transport: api,
      }),
    { wrapper },
  );
  act(() => result.current.setMessages([savedAnswer]));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  act(() =>
    result.current.restoreConversation(
      {
        ...retained,
        messages: [
          ...retained.messages,
          { role: 'user', id: 'again', content: 'Another' },
          {
            role: 'assistant',
            id: 'latest',
            content: JSON.stringify({ ...savedMeeting, agenda: 'Latest' }),
          },
        ],
      },
      { expectedRevision: result.current.recovery.revision },
    ),
  );
  expect(convert).not.toHaveBeenCalled();

  await act(async () => {
    await result.current.validateMessage('saved');
  });

  expect(convert).toHaveBeenCalledTimes(1);
  expect(
    result.current.messages.find(
      (m) => m.role === 'assistant' && m.id === 'saved',
    ),
  ).toMatchObject({
    result: { start: new Date(timestamp) },
  });
  expect(result.current.json?.agenda).toBe('Latest');
  expect(result.current.validation.status).toBe('idle');
  expect(api.requests).toHaveLength(0);
});

test('an unavailable calendar rejects both callers, retains the answer and allows a retry', async () => {
  const api = transport();
  const validate = vi
    .fn()
    .mockRejectedValueOnce(new Error('Calendar offline'))
    .mockResolvedValue(undefined);
  const schema = s.custom({ schema: meeting, validate });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        transport: api,
        messages: [savedAnswer],
      }),
    { wrapper },
  );

  await act(async () => {
    await Promise.all([
      expect(result.current.validateMessage('saved')).rejects.toThrow(
        'Calendar offline',
      ),
      expect(result.current.validateMessage('saved')).rejects.toThrow(
        'Calendar offline',
      ),
    ]);
  });

  expect(validate).toHaveBeenCalledTimes(1);
  expect(result.current.error?.message).toBe('Calendar offline');
  expect(result.current.validation.status).toBe('idle');
  expect(result.current.json).toEqual(savedMeeting);
  expect(result.current.preview?.start).toBe(timestamp);
  await act(async () => {
    await result.current.validateMessage('saved');
  });
  expect(validate).toHaveBeenCalledTimes(2);
  expect(result.current.result?.start).toEqual(new Date(timestamp));
  expect(result.current.error).toBeUndefined();
  expect(api.requests).toHaveLength(0);
});

test('diagnostic text never runs an application preview or becomes eligible for validation', async () => {
  const api = transport();
  const preview = vi.fn((value: unknown) => value);
  const validate = vi.fn();
  const schema = s.custom({
    schema: s.object('Meeting', {
      agenda: s.custom({ schema: s.string('Agenda'), preview }),
      start: s.string('Start'),
    }),
    validate,
    restore: 'automatic',
  });
  const { result } = renderHook(
    () => useStructuredChat({ schema, system: 'test', transport: api }),
    { wrapper },
  );
  const snapshot = {
    ...retained,
    messages: [
      ...retained.messages.slice(0, 2),
      {
        id: 'bad',
        role: 'assistant' as const,
        content: '{"agenda":"Partial"}',
      },
    ],
  };

  act(() =>
    result.current.restoreConversation(snapshot, {
      expectedRevision: result.current.recovery.revision,
      structuredHistory: 'preserve-diagnostics',
    }),
  );

  expect(result.current.recovery.diagnostics).toHaveLength(1);
  await expect(result.current.validateMessage('bad')).rejects.toThrow(
    /completed/,
  );
  expect(validate).not.toHaveBeenCalled();
  expect(preview).not.toHaveBeenCalled();
  expect(api.requests).toHaveLength(0);
});

test('a date in initial history survives an inline React schema', async () => {
  const api = transport();
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema: s.object('Meeting', {
          agenda: s.string('Agenda'),
          start: s.dateTime('Start'),
        }),
        system: 'test',
        messages: [savedAnswer],
        transport: api,
      }),
    { wrapper },
  );

  await waitFor(() =>
    expect(result.current.result?.start).toEqual(new Date(timestamp)),
  );

  expect(result.current.json?.start).toBe(timestamp);
  expect(api.requests).toHaveLength(0);
});

test('a changed wire shape cannot erase history or silently pass an explicit check', async () => {
  const api = transport();
  const schema = s.object('Meeting', {
    agenda: s.string('Agenda'),
    start: s.string('Start'),
  });
  const replacement = s.object('Meeting', {
    agenda: s.string('Agenda', { pattern: '^Approved' }),
    start: s.string('Start'),
  });
  const { result, rerender } = renderHook(
    ({ schema }) =>
      useStructuredChat({
        schema,
        system: 'test',
        transport: api,
        messages: [savedAnswer],
      }),
    { initialProps: { schema }, wrapper },
  );
  await waitFor(() => expect(result.current.validation.status).toBe('valid'));

  rerender({ schema: replacement });
  await act(async () => {
    await result.current.validateMessage('saved');
  });

  expect(result.current.validation.status).toBe('invalid');
  expect(result.current.json).toEqual(savedMeeting);
  expect(result.current.preview).toEqual(savedMeeting);
  expect(result.current.validation).toMatchObject({
    issues: [{ path: ['agenda'] }],
  });
  expect(result.current.result).toBeUndefined();
  expect(api.requests).toHaveLength(0);
});

test('a truncated live answer cannot be revalidated as completed JSON', async () => {
  const api = transport(Promise.resolve(), 'length');
  const validate = vi.fn();
  const schema = s.custom({ schema: meeting, validate });
  const { result } = renderHook(
    () =>
      useStructuredChat({
        schema,
        system: 'test',
        transport: api,
        debounceTime: 0,
      }),
    { wrapper },
  );

  act(() => result.current.sendMessage({ role: 'user', content: 'Plan' }));
  await waitFor(() =>
    expect(result.current.lastRunFinishReason).toBe('length'),
  );

  await expect(result.current.validateMessage('answer-1')).rejects.toThrow(
    /completed/,
  );
  expect(validate).not.toHaveBeenCalled();
  expect(api.requests).toHaveLength(1);
});
