import {
  computed,
  type Resource,
  ResourceStatus,
  signal,
  type Signal,
} from '@angular/core';
import { s } from '@hashbrownai/core';
import { vi } from 'vitest';
import {
  createResourceSnapshot,
  createResourceValue,
} from './create-resource-snapshot.fn';
import { uiCompletionResource } from './ui-completion-resource.fn';
import type { structuredCompletionResource } from './structured-completion-resource.fn';
import { structuredCompletionResourceWithMessage } from './structured-completion-resource-with-message.fn';
import { TAG_NAME_REGISTRY } from '../utils';
import { createUiKit } from '../utils/ui-kit.fn';

vi.mock('./structured-completion-resource-with-message.fn', () => ({
  structuredCompletionResourceWithMessage: vi.fn(),
}));

const structuredCompletionResourceMock = vi.mocked(
  structuredCompletionResourceWithMessage,
);

const assistantMessage = (id: string) =>
  signal({
    id,
    role: 'assistant' as const,
    toolCalls: [],
    json: undefined,
    result: undefined,
    preview: undefined,
    validation: { status: 'idle' as const },
  });

const withMessage = (
  ref: ReturnType<typeof structuredCompletionResource>,
  message = assistantMessage('assistant-1'),
) => ({ ref, message });

const createCompletionStub = (
  preview: Signal<unknown>,
  status = signal<ResourceStatus>('idle'),
  error = signal<Error | undefined>(undefined),
): ReturnType<typeof structuredCompletionResource> => {
  const result = computed(() =>
    status() === 'resolved' ? preview() : undefined,
  );
  const value = createResourceValue(
    computed(() => result() ?? null),
    status,
    error,
  );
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
    value,
    preview,
    json: result,
    validation: computed(() =>
      status() === 'resolved'
        ? { status: 'valid' as const, value: result() }
        : { status: 'idle' as const },
    ),
    result,
    isGenerating: signal(false),
    isRunningToolCalls: signal(false),
    sendingError: signal(undefined),
    generatingError: signal(undefined),
    snapshot: createResourceSnapshot(value, status, error),
    status,
    error,
    isLoading: signal(false),
    reload: vi.fn(),
    stop: vi.fn(),
    isSending: signal(false),
    isReceiving: signal(false),
    lastRunResult: signal(undefined),
    lastRunUsage: signal(undefined),
    lastRunFinishReason: signal(undefined),
    hasValue(): this is Resource<unknown> {
      return status() === 'resolved';
    },
  };
};

test('uiCompletionResource preserves shared state signal and setter identity', () => {
  structuredCompletionResourceMock.mockReset();
  const state = signal<{ panelId: string } | undefined>({ panelId: 'main' });
  const setState = vi.fn();
  const completion = createCompletionStub(signal<unknown>(null));
  Object.assign(completion, { state, setState });
  structuredCompletionResourceMock.mockReturnValue(withMessage(completion));
  const initialState = { panelId: 'main' };

  const resource = uiCompletionResource({
    components: [],
    input: signal('Describe a component'),
    system: 'System prompt',
    state: initialState,
  });

  expect(structuredCompletionResourceMock).toHaveBeenCalledWith(
    expect.objectContaining({ state: initialState }),
  );
  expect(resource.pendingInterrupts).toBe(completion.pendingInterrupts);
  expect(resource.isResuming).toBe(completion.isResuming);
  expect(resource.resume).toBe(completion.resume);
  expect(resource.state).toBe(state);
  expect(resource.setState).toBe(setState);
});

test('uiCompletionResource forwards the last run result signal', () => {
  structuredCompletionResourceMock.mockReset();
  const completion = createCompletionStub(signal<unknown>(null));
  structuredCompletionResourceMock.mockReturnValue(withMessage(completion));

  const resource = uiCompletionResource({
    components: [],
    input: signal('Describe a component'),
    system: 'System prompt',
  });

  expect(resource.lastRunResult).toBe(completion.lastRunResult);
  expect(resource.lastRunUsage).toBe(completion.lastRunUsage);
  expect(resource.lastRunFinishReason).toBe(completion.lastRunFinishReason);
});

test('uiCompletionResource renders a preview before a validated result is available', () => {
  // Arrange
  structuredCompletionResourceMock.mockReset();

  const completionValue = signal<unknown>(null);
  const completion = createCompletionStub(completionValue);
  structuredCompletionResourceMock.mockReturnValue(withMessage(completion));

  class TestComponent {}

  const resource = uiCompletionResource({
    components: [
      {
        component: TestComponent,
        name: 'TestComponent',
        description: 'test',
        props: {
          label: s.string('label'),
        },
      },
    ],
    input: signal('Describe a component'),
    system: 'system prompt',
  });

  // Act
  completionValue.set({
    ui: [
      {
        TestComponent: {
          props: {
            complete: true,
            partialValue: { label: 'Hello' },
            value: { label: 'Hello' },
          },
        },
      },
    ],
  });

  const message = resource.value();

  // Assert
  expect(completion.value()).toBeNull();
  expect(completion.hasValue()).toBe(false);
  expect(message?.role).toBe('assistant');
  expect(message?.content).toEqual({
    ui: [
      {
        TestComponent: {
          props: {
            complete: true,
            partialValue: { label: 'Hello' },
            value: { label: 'Hello' },
          },
        },
      },
    ],
  });
  expect(message?.toolCalls).toEqual([]);
  expect(message?.[TAG_NAME_REGISTRY]?.['TestComponent']?.component).toBe(
    TestComponent,
  );
});

test('uiCompletionResource output carries the id of the assistant message behind it', () => {
  // Arrange
  structuredCompletionResourceMock.mockReset();
  const completionValue = signal<unknown>({ ui: [] });
  structuredCompletionResourceMock.mockReturnValue(
    withMessage(
      createCompletionStub(completionValue),
      assistantMessage('assistant-42'),
    ),
  );

  // Act
  const resource = uiCompletionResource({
    components: [],
    input: signal('Describe a component'),
    system: 'System prompt',
  });

  // Assert
  expect(resource.value()?.id).toBe('assistant-42');
});

test('uiCompletionResource accepts UiKit inputs', () => {
  // Arrange
  structuredCompletionResourceMock.mockReset();

  const completionValue = signal<unknown>(null);
  structuredCompletionResourceMock.mockReturnValue(
    withMessage(createCompletionStub(completionValue)),
  );

  class TileComponent {}

  const uiKit = createUiKit({
    components: [
      {
        component: TileComponent,
        name: 'Tile',
        description: 'Tile component',
      },
    ],
  });

  const resource = uiCompletionResource({
    components: [uiKit],
    input: signal('Describe a component'),
    system: 'system prompt',
  });

  // Act
  completionValue.set({
    ui: [
      {
        Tile: {
          props: {
            complete: true,
            partialValue: {},
            value: {},
          },
        },
      },
    ],
  });

  const message = resource.value();

  // Assert
  expect(message?.[TAG_NAME_REGISTRY]?.['Tile']?.component).toBe(TileComponent);
});

test('uiCompletionResource passes reactive options through to structuredCompletionResource', () => {
  // Arrange
  structuredCompletionResourceMock.mockReset();
  structuredCompletionResourceMock.mockReturnValue(
    withMessage(createCompletionStub(signal<unknown>(null))),
  );
  const apiUrl = signal('/ui-completion');
  const system = signal('System prompt');
  const threadId = signal<string | undefined>('thread-a');

  // Act
  uiCompletionResource({
    components: [
      {
        component: class {},
        name: 'Card',
        description: 'Card component',
      },
    ],
    input: signal('Describe a component'),
    apiUrl,
    system,
    threadId,
  });

  // Assert
  const delegatedOptions = structuredCompletionResourceMock.mock.calls[0]?.[0];
  const delegatedSystem = delegatedOptions?.system as Signal<string>;

  expect(delegatedOptions).toEqual(
    expect.objectContaining({
      apiUrl,
      threadId,
    }),
  );
  expect(delegatedSystem).toBe(system);
  expect(delegatedSystem()).toBe('System prompt');

  system.set('Updated system prompt');

  expect(delegatedSystem()).toBe('Updated system prompt');
});

test('uiCompletionResource snapshot uses the exposed assistant message', () => {
  structuredCompletionResourceMock.mockReset();
  const status = signal<ResourceStatus>('resolved');
  const error = signal<Error | undefined>(undefined);
  structuredCompletionResourceMock.mockReturnValue(
    withMessage(createCompletionStub(signal({ ui: [] }), status, error)),
  );

  const resource = uiCompletionResource({
    components: [
      {
        component: class {},
        name: 'Card',
        description: 'Card component',
      },
    ],
    input: signal('Describe a component'),
    system: 'System prompt',
  });

  expect(resource.status()).toBe(status());
  expect(resource.error()).toBe(error());
  expect(resource.snapshot()).toEqual({
    status: 'resolved',
    value: resource.value(),
  });
  expect(resource.snapshot()).toEqual({
    status: 'resolved',
    value: expect.objectContaining({ role: 'assistant', toolCalls: [] }),
  });
});

test('uiCompletionResource propagates terminal errors through value', () => {
  structuredCompletionResourceMock.mockReset();
  const failure = new Error('UI completion failed');
  const status = signal<ResourceStatus>('resolved');
  const error = signal<Error | undefined>(undefined);
  const completionValue = signal<unknown>({ ui: [] });
  const value = computed(() => {
    if (status() === 'error') {
      throw error();
    }

    return completionValue();
  });
  structuredCompletionResourceMock.mockReturnValue(
    withMessage(createCompletionStub(value, status, error)),
  );
  const resource = uiCompletionResource({
    components: [
      {
        component: class {},
        name: 'Card',
        description: 'Card component',
      },
    ],
    input: signal('Describe a component'),
    system: 'System prompt',
  });

  error.set(failure);
  status.set('error');

  expect(resource.snapshot()).toEqual({ status: 'error', error: failure });
  expect(() => resource.value()).toThrow(failure);
});
