/* eslint-disable @typescript-eslint/no-explicit-any */
import { computed, ResourceStatus, signal, type Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { s } from '@hashbrownai/core';
import { vi } from 'vitest';
import { structuredChatResource } from './structured-chat-resource.fn';
import { structuredCompletionResource } from './structured-completion-resource.fn';
import { structuredCompletionResourceWithMessage } from './structured-completion-resource-with-message.fn';

vi.mock('@hashbrownai/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hashbrownai/core')>();
  return {
    ...actual,
    ɵassertRuntimeMessageSchedulingAllowed: vi.fn(),
    ɵgetRuntimeSchedulingState: () =>
      Object.assign(
        () => ({
          threadEpoch: 0,
          restorationEpoch: 0,
          successfulResumes: 0,
          recoveryRequired: false,
          isResuming: false,
          pending: false,
        }),
        { subscribe: () => () => undefined },
      ),
  };
});

vi.mock('./structured-chat-resource.fn', () => ({
  structuredChatResource: vi.fn(),
}));

const structuredChatResourceMock = vi.mocked(structuredChatResource);

const createChatStub = (
  valueSignal: Signal<any[]>,
  status = signal<ResourceStatus>('idle'),
  error = signal<Error | undefined>(undefined),
) => {
  return {
    pendingConversationRecovery: signal(undefined),
    resumeConversationRecovery: vi.fn(),
    recovery: signal({ revision: 0, required: false }),
    restoreConversation: vi.fn(),
    getRecoveryConfiguration: vi.fn(),
    pendingInterrupts: signal(undefined),
    isResuming: signal(false),
    resume: vi.fn(),
    state: signal<unknown>(undefined),
    setState: vi.fn(),
    value: valueSignal,
    result: computed(
      () => valueSignal().findLast((m) => m.role === 'assistant')?.result,
    ),
    validation: computed(() => ({
      status: valueSignal().length ? 'valid' : 'idle',
    })),
    preview: signal(undefined),
    json: signal(undefined),
    status,
    error,
    isLoading: signal(false),
    isSending: signal(false),
    isReceiving: signal(false),
    isGenerating: signal(false),
    isRunningToolCalls: signal(false),
    sendingError: signal<Error | undefined>(undefined),
    generatingError: signal<Error | undefined>(undefined),
    lastAssistantMessage: signal(undefined),
    sendMessage: vi.fn(),
    resendMessages: vi.fn(),
    setMessages: vi.fn(),
    reload: vi.fn(),
    stop: vi.fn(),
    hasValue: vi.fn(),
  } as unknown as ReturnType<typeof structuredChatResource>;
};

test('structuredCompletionResource preserves shared state signal and setter identity', () => {
  structuredChatResourceMock.mockReset();
  const state = signal<{ accountId: string } | undefined>({
    accountId: 'account-1',
  });
  const setState = vi.fn();
  const chat = createChatStub(signal<any[]>([]));
  Object.assign(chat, { state, setState });
  structuredChatResourceMock.mockReturnValue(chat);
  const initialState = { accountId: 'account-1' };

  const resource = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      system: 'System prompt',
      input: signal('Summarize this'),
      schema: s.object('summary', { summary: s.string('Summary') }),
      state: initialState,
    }),
  );

  expect(structuredChatResourceMock).toHaveBeenCalledWith(
    expect.objectContaining({ state: initialState }),
  );
  expect(resource.state).toBe(state);
  expect(resource.setState).toBe(setState);
});

test('structuredCompletionResource passes reactive options through without exposing persistence state', () => {
  // Arrange
  structuredChatResourceMock.mockReset();
  structuredChatResourceMock.mockReturnValue(createChatStub(signal<any[]>([])));
  const apiUrl = signal('/completion');
  const system = signal('System prompt');
  const threadId = signal<string | undefined>('thread-a');

  // Act
  const resource = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      apiUrl,
      system,
      threadId,
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  // Assert
  expect(structuredChatResourceMock).toHaveBeenCalledWith(
    expect.objectContaining({
      apiUrl,
      system,
      threadId,
    }),
  );
  expect(resource).not.toHaveProperty('isLoadingThread');
  expect(resource).not.toHaveProperty('isSavingThread');
  expect(resource).not.toHaveProperty('threadLoadError');
  expect(resource).not.toHaveProperty('threadSaveError');
  expect(resource).not.toHaveProperty('threadId');

  threadId.set('thread-b');

  const delegatedOptions = structuredChatResourceMock.mock.calls[0]?.[0];
  const delegatedThreadId = delegatedOptions?.threadId as Signal<
    string | undefined
  >;

  expect(delegatedThreadId()).toBe('thread-b');
});

test('structuredCompletionResource preserves a literal empty threadId option', () => {
  structuredChatResourceMock.mockReset();
  structuredChatResourceMock.mockReturnValue(createChatStub(signal<any[]>([])));

  TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      system: 'System prompt',
      threadId: '',
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  expect(structuredChatResourceMock).toHaveBeenCalledWith(
    expect.objectContaining({
      threadId: '',
    }),
  );
});

test('structuredCompletionResource snapshot uses the exposed completion value', () => {
  structuredChatResourceMock.mockReset();
  const completion = { summary: 'Completed response' };
  const status = signal<ResourceStatus>('resolved');
  const error = signal<Error | undefined>(undefined);
  structuredChatResourceMock.mockReturnValue(
    createChatStub(
      signal<any[]>([{ role: 'assistant', toolCalls: [], result: completion }]),
      status,
      error,
    ),
  );

  const resource = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      system: 'System prompt',
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  expect(resource.value()).toBe(completion);
  expect(resource.status()).toBe(status());
  expect(resource.error()).toBe(error());
  expect(resource.snapshot()).toEqual({
    status: 'resolved',
    value: completion,
  });
});

test('the completion exposes the assistant message its value comes from', () => {
  // Arrange
  structuredChatResourceMock.mockReset();
  const assistant = {
    id: 'assistant-7',
    role: 'assistant',
    result: { summary: 'Completed response' },
    toolCalls: [],
  };
  structuredChatResourceMock.mockReturnValue(
    createChatStub(
      signal<any[]>([
        { id: 'user-1', role: 'user', content: 'Summarize this' },
        assistant,
      ]),
    ),
  );

  // Act
  const { ref, message } = TestBed.runInInjectionContext(() =>
    structuredCompletionResourceWithMessage({
      system: 'System prompt',
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  // Assert
  expect(message()).toBe(assistant);
  expect(ref.value()).toBe(assistant.result);
});

test.each([
  { label: 'false', output: false },
  { label: 'zero', output: 0 },
  { label: 'an empty string', output: '' },
])('structuredCompletionResource retains $label output', ({ output }) => {
  structuredChatResourceMock.mockReset();
  const status = signal<ResourceStatus>('resolved');
  const error = signal<Error | undefined>(undefined);
  structuredChatResourceMock.mockReturnValue(
    createChatStub(
      signal<any[]>([{ role: 'assistant', toolCalls: [], result: output }]),
      status,
      error,
    ),
  );

  const resource = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      system: 'System prompt',
      input: signal('Return a falsey value'),
      schema: s.anyOf([
        s.boolean('Boolean output'),
        s.number('Number output'),
        s.string('String output'),
      ]),
    }),
  );

  expect(resource.value()).toBe(output);
  expect(resource.hasValue()).toBe(true);
  expect(resource.snapshot()).toEqual({ status: 'resolved', value: output });
});

test('structuredCompletionResource propagates terminal errors through value', () => {
  structuredChatResourceMock.mockReset();
  const failure = new Error('Structured completion failed');
  const status = signal<ResourceStatus>('resolved');
  const error = signal<Error | undefined>(undefined);
  const messages = signal<any[]>([
    {
      role: 'assistant',
      toolCalls: [],
      result: { summary: 'Completed response' },
    },
  ]);
  const value = computed(() => {
    if (status() === 'error') {
      throw error();
    }

    return messages();
  });
  structuredChatResourceMock.mockReturnValue(
    createChatStub(value, status, error),
  );
  const resource = TestBed.runInInjectionContext(() =>
    structuredCompletionResource({
      system: 'System prompt',
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  error.set(failure);
  status.set('error');

  expect(resource.snapshot()).toEqual({ status: 'error', error: failure });
  expect(() => resource.value()).toThrow(failure);
});

test('structuredCompletionResource keeps its value when an activity trails the answer', () => {
  structuredChatResourceMock.mockReset();
  const assistant = {
    id: 'assistant-1',
    role: 'assistant',
    result: { summary: 'Completed response' },
    toolCalls: [],
  };
  structuredChatResourceMock.mockReturnValue(
    createChatStub(
      signal<any[]>([
        { id: 'user-1', role: 'user', content: 'Summarize this' },
        assistant,
        {
          id: 'activity-1',
          role: 'activity',
          activityType: 'progress',
          content: { step: 'done' },
          links: { assistantMessageId: 'assistant-1' },
        },
      ]),
    ),
  );

  const { ref, message } = TestBed.runInInjectionContext(() =>
    structuredCompletionResourceWithMessage({
      system: 'System prompt',
      input: signal('Summarize this'),
      schema: s.object('summary', {
        summary: s.string('Summary'),
      }),
    }),
  );

  expect(message()).toBe(assistant);
  expect(ref.value()).toBe(assistant.result);
});
