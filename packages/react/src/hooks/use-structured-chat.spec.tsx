import { act, renderHook } from '@testing-library/react';
import { type ReactNode } from 'react';
import { s } from '@hashbrownai/core';
import { HashbrownProvider } from '../hashbrown-provider';
import { useStructuredChat } from './use-structured-chat';

const createChatRuntimeMock = vi.hoisted(() => vi.fn());

vi.mock('@hashbrownai/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hashbrownai/core')>();

  return {
    ...actual,
    createChatRuntime: createChatRuntimeMock,
    ɵstructuredChat: (
      runtime: Pick<ReturnType<typeof actual.createChatRuntime>, 'messages'>,
    ) => {
      const snapshot = { messages: runtime.messages(), validating: false };
      return {
        signal: Object.assign(() => snapshot, {
          subscribe: () => () => undefined,
        }),
        start: () => () => undefined,
        configure: vi.fn(),
      };
    },
    ɵassertRuntimeMessageSchedulingAllowed: vi.fn(),
  };
});

test('useStructuredChat initializes with the provided message history', () => {
  const messages = [
    {
      role: 'user' as const,
      content: 'What is the current portfolio risk?',
    },
  ];
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockImplementation((init) =>
    createRuntimeStub({ messages: init.messages ?? [] }),
  );

  const { result } = renderHook(
    () =>
      useStructuredChat({
        system: 'You are a portfolio analyst.',
        schema: s.object('risk summary', {
          risk: s.string('Risk level'),
        }),
        messages,
      }),
    { wrapper: ProviderWrapper },
  );

  expect(result.current.messages).toEqual(messages);
});

test('useStructuredChat preserves thread identity property presence on updates', () => {
  const runtime = createRuntimeStub({ messages: [] });
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockReturnValue(runtime);
  type HookProps = {
    system: string;
    threadId?: string | undefined;
  };

  const { result, rerender } = renderHook(
    ({ system, ...threadOptions }: HookProps) =>
      useStructuredChat({
        system,
        schema: s.object('risk summary', {
          risk: s.string('Risk level'),
        }),
        ...threadOptions,
      }),
    {
      initialProps: {
        system: 'You are a portfolio analyst.',
      } as HookProps,
      wrapper: ProviderWrapper,
    },
  );

  expect(result.current).not.toHaveProperty('isLoadingThread');
  expect(result.current).not.toHaveProperty('isSavingThread');
  expect(result.current).not.toHaveProperty('threadLoadError');
  expect(result.current).not.toHaveProperty('threadSaveError');
  expect(result.current).not.toHaveProperty('threadId');
  runtime.updateOptions.mockClear();

  rerender({ system: 'You are a concise portfolio analyst.' });

  const omittedUpdate = runtime.updateOptions.mock.calls.at(-1)?.[0];
  expect(omittedUpdate).toBeDefined();
  expect(Object.hasOwn(omittedUpdate, 'threadId')).toBe(false);

  rerender({
    system: 'You are a concise portfolio analyst.',
    threadId: undefined,
  });

  const clearedUpdate = runtime.updateOptions.mock.calls.at(-1)?.[0];
  expect(Object.hasOwn(clearedUpdate, 'threadId')).toBe(true);
  expect(clearedUpdate).toMatchObject({ threadId: undefined });

  rerender({
    system: 'You are a concise portfolio analyst.',
    threadId: 'thread-changed',
  });

  expect(runtime.updateOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ threadId: 'thread-changed' }),
  );

  rerender({ system: 'You are a concise portfolio analyst.', threadId: '' });

  expect(runtime.updateOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ threadId: '' }),
  );
});

test('useStructuredChat seeds, observes, and delegates shared agent state', () => {
  // Arrange
  const initialState = { portfolioId: 'alpha' };
  const stateSignal = createMutableSignal(initialState);
  const runtime = createRuntimeStub({ messages: [], state: stateSignal });
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockReturnValue(runtime);

  const { result, rerender } = renderHook(
    ({ state }: { state: { portfolioId: string } }) =>
      useStructuredChat({
        system: 'You are a portfolio analyst.',
        schema: s.object('risk summary', {
          risk: s.string('Risk level'),
        }),
        state,
      }),
    {
      initialProps: { state: initialState },
      wrapper: ProviderWrapper,
    },
  );

  // Act
  act(() => stateSignal.set({ portfolioId: 'beta' }));
  result.current.setState({ portfolioId: 'gamma' });
  rerender({ state: { portfolioId: 'delta' } });

  // Assert
  expect(createChatRuntimeMock).toHaveBeenCalledTimes(1);
  expect(createChatRuntimeMock.mock.calls[0]?.[0].state).toBe(initialState);
  expect(result.current.state).toEqual({ portfolioId: 'beta' });
  expect(runtime.setState).toHaveBeenCalledWith({ portfolioId: 'gamma' });
  expect(runtime.updateOptions.mock.calls).not.toContainEqual([
    expect.objectContaining({ state: expect.anything() }),
  ]);
});

test('useStructuredChat applies a changed schema and ignores an equal one', () => {
  // Arrange
  const runtime = createRuntimeStub({ messages: [] });
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockReturnValue(runtime);
  const first = () => s.object('Answer', { risk: s.string('Risk level') });
  const second = s.object('Answer', { score: s.number('Risk score') });
  const initialProps: { schema: s.SchemaOutput } = { schema: first() };
  const { rerender } = renderHook(
    ({ schema }: { schema: s.SchemaOutput }) =>
      useStructuredChat({ system: 'You are a portfolio analyst.', schema }),
    { initialProps, wrapper: ProviderWrapper },
  );
  const initial = createChatRuntimeMock.mock.calls[0]?.[0].responseSchema;
  runtime.updateOptions.mockClear();

  // Act
  rerender({ schema: first() });
  const afterEqual = runtime.updateOptions.mock.calls.length;
  rerender({ schema: second });

  // Assert
  expect(afterEqual).toBe(0);
  expect(createChatRuntimeMock).toHaveBeenCalledTimes(1);
  expect(runtime.updateOptions).toHaveBeenLastCalledWith(
    expect.objectContaining({ responseSchema: second }),
  );
  expect(initial).not.toBe(second);
});

function ProviderWrapper({ children }: { children: ReactNode }) {
  return <HashbrownProvider url="/chat">{children}</HashbrownProvider>;
}

test('useStructuredChat exposes the last run result from the runtime', () => {
  const lastRunResult = createMutableSignal<unknown>(undefined);
  const runtime = createRuntimeStub({ messages: [], lastRunResult });
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockReturnValue(runtime);

  const { result } = renderHook(
    () =>
      useStructuredChat({
        system: 'You are a helpful assistant.',
        schema: s.object('risk summary', { risk: s.string('Risk level') }),
      }),
    { wrapper: ProviderWrapper },
  );
  const before = result.current.lastRunResult;
  act(() => lastRunResult.set({ verdict: 'approved' }));

  expect(before).toBeUndefined();
  expect(result.current.lastRunResult).toEqual({ verdict: 'approved' });
});

function createRuntimeStub({
  messages,
  state = createMutableSignal<unknown>(undefined),
  lastRunResult = createSignal<unknown>(undefined),
  lastRunUsage = createSignal<unknown>(undefined),
  lastRunFinishReason = createSignal<unknown>(undefined),
}: {
  messages: unknown[];
  state?: ReturnType<typeof createMutableSignal<unknown>>;
  lastRunResult?: ReturnType<typeof createSignal<unknown>>;
  lastRunUsage?: ReturnType<typeof createSignal<unknown>>;
  lastRunFinishReason?: ReturnType<typeof createSignal<unknown>>;
}) {
  return {
    state,
    messages: createSignal(messages),
    pendingConversationRecovery: createSignal(undefined),
    resumeConversationRecovery: vi.fn(),
    recovery: createSignal({ revision: 0, required: false }),
    restoreConversation: vi.fn(),
    getRecoveryConfiguration: vi.fn(),
    subagents: createSignal(Object.freeze([])),
    pendingInterrupts: createSignal(undefined),
    isResuming: createSignal(false),
    resume: vi.fn(),
    isReceiving: createSignal(false),
    isSending: createSignal(false),
    isGenerating: createSignal(false),
    isRunningToolCalls: createSignal(false),
    isLoading: createSignal(false),
    exhaustedRetries: createSignal(false),
    error: createSignal(undefined),
    sendingError: createSignal(undefined),
    generatingError: createSignal(undefined),
    lastAssistantMessage: createSignal(undefined),
    lastRunResult,
    lastRunUsage,
    lastRunFinishReason,
    isLoadingThread: createSignal(false),
    isSavingThread: createSignal(false),
    threadLoadError: createSignal(undefined),
    threadSaveError: createSignal(undefined),
    start: vi.fn(() => vi.fn()),
    updateOptions: vi.fn(),
    sendMessage: vi.fn(),
    resendMessages: vi.fn(),
    stop: vi.fn(),
    setState: vi.fn(),
    setMessages: vi.fn(),
  };
}

function createMutableSignal<T>(initialValue: T) {
  let value = initialValue;
  const subscribers = new Set<(newValue: T) => void>();
  const signal = (() => value) as {
    (): T;
    subscribe(onChange: (newValue: T) => void): () => void;
    set(newValue: T): void;
  };
  signal.subscribe = vi.fn((onChange: (newValue: T) => void) => {
    subscribers.add(onChange);
    onChange(value);

    return () => subscribers.delete(onChange);
  });
  signal.set = (newValue: T) => {
    value = newValue;
    subscribers.forEach((subscriber) => subscriber(newValue));
  };

  return signal;
}

function createSignal<T>(value: T) {
  const signal = (() => value) as {
    (): T;
    subscribe(onChange: (newValue: T) => void): () => void;
  };
  signal.subscribe = vi.fn(() => () => undefined);

  return signal;
}

test('useStructuredChat exposes the last run usage and finish reason from the runtime', () => {
  const lastRunUsage = createMutableSignal<unknown>(undefined);
  const lastRunFinishReason = createMutableSignal<unknown>(undefined);
  const runtime = createRuntimeStub({
    messages: [],
    lastRunUsage,
    lastRunFinishReason,
  });
  createChatRuntimeMock.mockReset();
  createChatRuntimeMock.mockReturnValue(runtime);

  const { result } = renderHook(
    () =>
      useStructuredChat({
        system: 'You are a helpful assistant.',
        schema: s.object('risk summary', { risk: s.string('Risk level') }),
      }),
    { wrapper: ProviderWrapper },
  );
  act(() => {
    lastRunUsage.set([{ provider: 'openai', inputTokens: 4, outputTokens: 2 }]);
    lastRunFinishReason.set('length');
  });

  expect(result.current.lastRunUsage).toEqual([
    { provider: 'openai', inputTokens: 4, outputTokens: 2 },
  ]);
  expect(result.current.lastRunFinishReason).toBe('length');
});
