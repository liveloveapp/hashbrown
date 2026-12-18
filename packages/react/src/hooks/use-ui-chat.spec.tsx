import { renderHook } from '@testing-library/react';
import { createElement } from 'react';
import {
  type ComponentFallbackProps,
  s,
  ɵcreateUiKit,
} from '@hashbrownai/core';
import { vi } from 'vitest';
import { exposeComponent } from '../expose-component.fn';
import { useStructuredChat } from './use-structured-chat';
import { useUiChat } from './use-ui-chat';

vi.mock('./use-structured-chat', () => ({
  useStructuredChat: vi.fn(),
}));

const useStructuredChatMock = vi.mocked(useStructuredChat, { partial: true });

test('useUiChat renders components from UiKit and exposed component inputs', () => {
  // Arrange
  const UiKitButton = ({ label }: { label: string }) =>
    createElement('button', null, label);
  const ExtraButton = ({ label }: { label: string }) =>
    createElement('button', null, label);
  const FallbackButton = ({ partialProps }: ComponentFallbackProps) =>
    createElement('span', null, String(partialProps?.['label'] ?? 'loading'));

  const uiKit = ɵcreateUiKit({
    components: [
      exposeComponent(UiKitButton, {
        name: 'UiKitButton',
        description: 'kit button',
        props: {
          label: s.string('label'),
        },
      }),
    ],
  });

  useStructuredChatMock.mockReturnValue({
    messages: [
      {
        id: 'assistant-1',
        role: 'assistant',
        json: undefined,
        result: undefined,
        validation: { status: 'idle' },
        preview: {
          ui: [
            {
              UiKitButton: {
                props: {
                  complete: true,
                  partialValue: { label: 'One' },
                  value: { label: 'One' },
                },
              },
            },
            {
              ExtraButton: {
                props: {
                  complete: false,
                  partialValue: { label: 'Loading' },
                },
              },
            },
          ],
        },
        toolCalls: [],
      },
    ],
  });

  // Act
  const { result } = renderHook(() =>
    useUiChat({
      system: 'system prompt',
      components: [
        uiKit,
        exposeComponent(ExtraButton, {
          name: 'ExtraButton',
          description: 'extra button',
          props: {
            label: s.string('label'),
          },
          fallback: FallbackButton,
        }),
      ],
    }),
  );

  const message = result.current.messages[0];
  const ui = message?.role === 'assistant' ? (message.ui ?? []) : [];

  // Assert
  expect(ui).toHaveLength(2);
  expect(ui[0]?.type).toBe(UiKitButton);
  expect(ui[1]?.type).toBe(FallbackButton);
});

test('useUiChat forwards the system prompt string unchanged', () => {
  // Arrange
  const Button = ({ label }: { label: string }) =>
    createElement('button', null, label);
  const uiKit = ɵcreateUiKit({
    components: [
      exposeComponent(Button, {
        name: 'UiKitButton',
        description: 'kit button',
        props: {
          label: s.string('label'),
        },
      }),
    ],
  });
  useStructuredChatMock.mockReturnValue({
    messages: [],
  });

  // Act
  renderHook(() =>
    useUiChat({
      system: 'Answer with a single UiKitButton.',
      components: [uiKit],
    }),
  );

  // Assert
  expect(useStructuredChatMock).toHaveBeenCalledWith(
    expect.objectContaining({ system: 'Answer with a single UiKitButton.' }),
  );
});

test('useUiChat forwards and returns shared agent state unchanged', () => {
  // Arrange
  const state = { screen: 'checkout' };
  const setState = vi.fn();
  useStructuredChatMock.mockReturnValue({
    messages: [],
    state,
    setState,
  });

  // Act
  const { result } = renderHook(() =>
    useUiChat({
      system: 'system prompt',
      components: [],
      state,
    }),
  );

  // Assert
  expect(useStructuredChatMock).toHaveBeenCalledWith(
    expect.objectContaining({ state }),
  );
  expect(result.current.state).toBe(state);
  expect(result.current.setState).toBe(setState);
});

test('useUiChat passes activity messages through', () => {
  // Arrange
  const activity = {
    id: 'activity-1',
    role: 'activity' as const,
    activityType: 'progress',
    content: { step: 'Searching' },
    links: { assistantMessageId: 'assistant-1' },
  };
  useStructuredChatMock.mockReturnValue({
    messages: [
      { id: 'user-1', role: 'user', content: 'Find flights' },
      {
        id: 'assistant-1',
        role: 'assistant',
        json: undefined,
        result: undefined,
        validation: { status: 'idle' },
        preview: { ui: [] },
        toolCalls: [],
      },
      activity,
    ],
  });

  // Act
  const { result } = renderHook(() =>
    useUiChat({
      system: 'system prompt',
      components: [],
    }),
  );

  // Assert
  expect(result.current.messages.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'activity',
  ]);
  expect(result.current.messages[2]).toBe(activity);
  expect(result.current.lastAssistantMessage?.id).toBe('assistant-1');
});
