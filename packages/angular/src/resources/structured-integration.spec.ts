import { z } from 'zod';
import { type AGUIEvent, EventType } from '@ag-ui/core';
import { s, type TransportRequest } from '@hashbrownai/core';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHashbrown } from '../providers/provide-hashbrown.fn';
import { structuredChatResource } from './structured-chat-resource.fn';
import { structuredCompletionResource } from './structured-completion-resource.fn';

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
test('chat retains the preview and issue paths after validation fails', async () => {
  const api = transport();
  const schema = s.custom({
    schema: meeting,
    validate: ({ start }, ctx) => {
      if (start instanceof Date)
        ctx.addIssue({ message: 'Booked', path: ['start'] });
    },
  });
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema,
      transport: api,
      system: 'test',
      debounce: 0,
    }),
  );

  chat.sendMessage({ role: 'user', content: 'meeting' });
  await vi.waitFor(() => expect(chat.validation().status).toBe('invalid'));

  expect(chat.validation()).toMatchObject({
    issues: [{ message: 'Booked', path: ['start'] }],
  });
  expect(chat.json()?.start).toBe(timestamp);
  expect(chat.preview()?.agenda).toBe('Design review');
  expect(chat.result()).toBeUndefined();
  expect(chat.error()).toBeUndefined();
  expect(chat.status()).toBe('resolved');
  expect(chat.hasValue()).toBe(true);
  expect(chat.lastAssistantMessage()?.preview).toBe(chat.preview());
  expect(chat.value().at(-1)).not.toHaveProperty('content');
  expect(api.requests).toHaveLength(1);
});

test('completion streams without publishing a partial resource value', async () => {
  const gate = Promise.withResolvers<void>();
  const api = transport(gate.promise);
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const completion = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      schema: meeting,
      input: signal('meeting'),
      transport: api,
      system: 'test',
      debounce: 0,
    }),
  );
  TestBed.flushEffects();

  await vi.waitFor(() =>
    expect(completion.preview()).toEqual({ agenda: 'Design' }),
  );
  expect(completion.hasValue()).toBe(false);
  expect(completion.value()).toBeNull();
  gate.resolve();
  await vi.waitFor(() => expect(completion.validation().status).toBe('valid'));

  expect(completion.result()?.start).toEqual(new Date(timestamp));
  expect(completion.json()?.start).toBe(timestamp);
  expect(completion.value()).toBe(completion.result());
  expect(completion.snapshot()).toEqual({
    status: 'resolved',
    value: completion.result(),
  });
  expect(completion.hasValue()).toBe(true);
});

test('a valid null is distinguishable from a missing completion', async () => {
  const api = transport();
  const schema = s.custom({ schema: meeting, transform: () => null });
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const completion = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      input: signal('meeting'),
      system: 'test',
      debounce: 0,
      schema,
      transport: api,
    }),
  );
  TestBed.flushEffects();

  await vi.waitFor(() => expect(completion.validation().status).toBe('valid'));

  expect(completion.hasValue()).toBe(true);
  expect(completion.result()).toBeNull();
  expect(completion.snapshot()).toEqual({ status: 'resolved', value: null });
});

test('an explicit validator receives finalized children and controls the result', async () => {
  const api = transport();
  const validator = z
    .object({ start: z.date(), agenda: z.string() })
    .transform((v) => v.start.getUTCFullYear());
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      system: 'test',
      debounce: 0,
      schema: meeting,
      validator,
      transport: api,
    }),
  );

  chat.sendMessage({ role: 'user', content: 'meeting' });

  await vi.waitFor(() => expect(chat.result()).toBe(2026));
  const year: number | undefined = chat.result();
  expect(year).toBe(2026);
  expect(chat.json()?.start).toBe(timestamp);
});

test('same-shaped Angular schema changes are captured before sending', async () => {
  const api = transport();
  const make = (n: number) => s.custom({ schema: meeting, transform: () => n });
  const schema = signal(make(1));
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      system: 'test',
      debounce: 0,
      schema,
      transport: api,
    }),
  );

  schema.set(make(2));
  chat.sendMessage({ role: 'user', content: 'meeting' });

  await vi.waitFor(() => expect(chat.result()).toBe(2));
  expect(chat.lastAssistantMessage()?.result).toBe(2);
});

test('reload keeps earlier answers and replays their JSON without transforming them again', async () => {
  const api = transport();
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema: meeting,
      transport: api,
      system: 'test',
      debounce: 0,
    }),
  );
  chat.sendMessage({ role: 'user', content: 'first' });
  await vi.waitFor(() => expect(chat.validation().status).toBe('valid'));
  const first = chat.result();
  chat.sendMessage({ role: 'user', content: 'second' });
  await vi.waitFor(() =>
    expect(chat.lastAssistantMessage()?.id).toBe('answer-2'),
  );

  expect(chat.reload()).toBe(true);
  await vi.waitFor(() =>
    expect(chat.lastAssistantMessage()?.id).toBe('answer-3'),
  );

  expect(
    api.requests[2].input.messages.find((m) => m.role === 'assistant')?.content,
  ).toContain(timestamp);
  expect(chat.value().find((m) => m.role === 'assistant')?.result).toBe(first);
  expect(chat.result()?.start).toEqual(new Date(timestamp));
});

test('reload returns false for empty history', () => {
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema: meeting,
      system: 'test',
      transport: transport(),
    }),
  );

  const reloaded = chat.reload();

  expect(reloaded).toBe(false);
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
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema: meeting,
      system: 'test',
      messages,
      transport: api,
      debounce: 0,
    }),
  );

  expect(chat.reload()).toBe(true);
  await vi.waitFor(() => expect(chat.validation().status).toBe('valid'));

  expect(api.requests).toHaveLength(1);
  expect(
    api.requests[0].input.messages.filter((m) => m.role !== 'system'),
  ).toMatchObject([messages[0]]);
  expect(messages).toEqual(original);
});

test('reload removes the last assistant without mutating history', async () => {
  const api = transport();
  const messages = [
    { id: 'user-1', role: 'user' as const, content: 'Summarize this' },
    {
      id: 'assistant-1',
      role: 'assistant' as const,
      content: { agenda: 'Design', start: timestamp },
      toolCalls: [],
    },
  ];
  const original = structuredClone(messages);
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema: meeting,
      system: 'test',
      messages,
      transport: api,
      debounce: 0,
    }),
  );

  expect(chat.reload()).toBe(true);
  await vi.waitFor(() => expect(chat.validation().status).toBe('valid'));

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

test('restoration reads a newly assigned schema before the next Angular effect', async () => {
  const api = transport();
  const oldTag = vi.fn(() => 'previous');
  const newTag = vi.fn(() => 'current');
  const schema = signal(
    s.custom({ schema: meeting, transform: oldTag, restore: 'automatic' }),
  );
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema,
      system: 'test',
      transport: api,
      messages: [savedAnswer],
    }),
  );
  await vi.waitFor(() => expect(chat.result()).toBe('previous'));
  chat.setMessages([savedAnswer]);
  await vi.waitFor(() => expect(oldTag).toHaveBeenCalledTimes(2));
  const expectedRevision = chat.recovery().revision;

  expect(() =>
    chat.restoreConversation(retained, {
      expectedRevision: expectedRevision + 1,
    }),
  ).toThrow(/revision/i);
  schema.set(
    s.custom({ schema: meeting, transform: newTag, restore: 'automatic' }),
  );
  chat.restoreConversation(retained, { expectedRevision });
  await vi.waitFor(() => expect(chat.validation().status).toBe('valid'));

  expect(oldTag).toHaveBeenCalledTimes(2);
  expect(newTag).toHaveBeenCalledTimes(1);
  expect(chat.result()).toBe('current');
  expect(chat.json()?.start).toBe(timestamp);
  expect(api.requests).toHaveLength(0);
});

test('a new historical schema retires a pending validation even without another request', async () => {
  const api = transport();
  const gate = Promise.withResolvers<void>();
  const first = vi.fn(async () => {
    await gate.promise;
    return 'old';
  });
  const second = vi.fn(async () => 'new');
  const schema = signal(s.custom({ schema: meeting, transform: first }));
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema,
      system: 'test',
      transport: api,
      messages: [savedAnswer],
    }),
  );
  const pending = chat.validateMessage('saved');
  await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(1));

  schema.set(s.custom({ schema: meeting, transform: second }));
  TestBed.tick();
  gate.resolve();
  await pending;

  expect(chat.validation().status).toBe('idle');
  expect(chat.result()).toBeUndefined();
  expect(chat.json()).toEqual(savedMeeting);
  await chat.validateMessage('saved');
  expect(chat.result()).toBe('new');
  expect(api.requests).toHaveLength(0);
});

test('restored Zod transforms run on demand once per check', async () => {
  const api = transport();
  const convert = vi.fn((text: string) => new Date(text));
  const schema = z.strictObject({
    agenda: z.string(),
    start: z.string().transform(convert),
  });
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema,
      system: 'test',
      transport: api,
      messages: [savedAnswer],
    }),
  );
  chat.setMessages([savedAnswer]);
  await vi.waitFor(() => expect(chat.isLoading()).toBe(false));
  chat.restoreConversation(retained, {
    expectedRevision: chat.recovery().revision,
  });
  expect(convert).not.toHaveBeenCalled();

  await Promise.all([
    chat.validateMessage('saved'),
    chat.validateMessage('saved'),
  ]);

  expect(convert).toHaveBeenCalledTimes(1);
  expect(chat.result()?.start).toEqual(new Date(timestamp));
  expect(JSON.stringify(chat.json())).toBe(retained.messages[2].content);
  expect(api.requests).toHaveLength(0);
});

test('a pending calendar check cannot overwrite a same-ID replacement', async () => {
  const api = transport();
  const gate = Promise.withResolvers<void>();
  const validate = vi.fn(async () => {
    await gate.promise;
  });
  const schema = s.custom({ schema: meeting, validate });
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({
      schema,
      system: 'test',
      transport: api,
      messages: [savedAnswer],
    }),
  );
  chat.setMessages([savedAnswer]);
  await vi.waitFor(() => expect(chat.isLoading()).toBe(false));
  chat.restoreConversation(retained, {
    expectedRevision: chat.recovery().revision,
  });
  expect(validate).not.toHaveBeenCalled();

  const pending = Promise.all([
    chat.validateMessage('saved'),
    chat.validateMessage('saved'),
  ]);
  await vi.waitFor(() => expect(validate).toHaveBeenCalledTimes(1));
  chat.setMessages([savedAnswer]);
  gate.resolve();
  await pending;

  expect(chat.validation().status).toBe('idle');
  expect(chat.result()).toBeUndefined();
  await chat.validateMessage('saved');
  expect(validate).toHaveBeenCalledTimes(2);
  expect(chat.result()?.start).toEqual(new Date(timestamp));
  expect(JSON.stringify(chat.json())).toBe(retained.messages[2].content);
  expect(api.requests).toHaveLength(0);
});

test('automatic history reports invalid tags without losing JSON or retrying the model', async () => {
  const api = transport();
  const schema = s.object('Meeting', {
    agenda: s.custom({
      schema: s.string('Agenda'),
      restore: 'automatic',
      validate: (text, ctx) => {
        if (text !== text.trim()) ctx.addIssue({ message: 'Remove spaces' });
      },
    }),
    start: s.dateTime('Time'),
  });
  TestBed.configureTestingModule({
    providers: [provideHashbrown({ baseUrl: '/chat' })],
  });
  const chat = TestBed.runInInjectionContext(() =>
    structuredChatResource({ schema, system: 'test', transport: api }),
  );

  chat.restoreConversation(retained, {
    expectedRevision: chat.recovery().revision,
  });
  await vi.waitFor(() => expect(chat.validation().status).toBe('invalid'));

  expect(chat.validation()).toMatchObject({
    issues: [{ path: ['agenda'], message: 'Remove spaces' }],
  });
  expect(chat.json()).toEqual(savedMeeting);
  expect(chat.preview()?.start).toBe(timestamp);
  expect(chat.result()).toBeUndefined();
  expect(api.requests).toHaveLength(0);
});
