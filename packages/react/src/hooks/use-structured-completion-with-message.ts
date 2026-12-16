import { Chat, s } from '@hashbrownai/core';
import { useMemo } from 'react';
import { structuredUi } from './structured-ui';
import { useCompletionInput } from './use-completion-input';
import { useStructuredChat } from './use-structured-chat';
import type {
  UseStructuredCompletionOptions,
  UseStructuredCompletionResult,
} from './use-structured-completion';

/**
 * Runs a structured completion and also returns the assistant message its
 * output comes from, so a wrapper such as `useUiCompletion` can expose that
 * message's canonical id.
 *
 * @internal
 * @param options - The options for the structured completion.
 * @returns The completion result and the assistant message behind its
 * output, or `null` when there is no output yet.
 */
export function useStructuredCompletionWithMessage<
  Input,
  Schema extends s.SchemaOutput,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
>(
  options: UseStructuredCompletionOptions<
    Input,
    Schema,
    State,
    Result,
    ValidatorInput
  >,
): {
  readonly result: UseStructuredCompletionResult<Schema, State, Result>;
  readonly message: Chat.StructuredAssistantMessage<
    s.InferSchemaInput<Schema>,
    s.InferPreview<Schema>,
    Result,
    Chat.AnyTool
  > | null;
} {
  const { setMessages, ...chat } = useStructuredChat<
    Schema,
    Chat.AnyTool,
    State,
    Result,
    ValidatorInput
  >(options);
  useCompletionInput(options.input, chat.resume, setMessages);

  const ui = structuredUi in options;
  const message = useMemo(() => {
    const messages = chat.messages;
    if (ui) {
      // UI completions still render the first eligible assistant in the transcript.
      const first = messages.find(
        (m) => m.role === 'assistant' && !m.toolCalls.length && !!m.preview,
      );
      return first?.role === 'assistant' ? first : null;
    }
    const latest = messages.findLast(
      (m) =>
        m.role !== 'activity' &&
        m.role !== 'error' &&
        !m.subagentRunId &&
        (m.role === 'user' ||
          (!m.toolCalls.length &&
            !(m.serverToolCalls?.length && m.preview === undefined))),
    );
    return latest?.role === 'assistant' ? latest : null;
  }, [chat.messages, ui]);
  const result: UseStructuredCompletionResult<Schema, State, Result> = {
    json: chat.json,
    preview: ui ? message?.preview : chat.preview,
    result: chat.result,
    validation: chat.validation,
    pendingInterrupts: chat.pendingInterrupts,
    isResuming: chat.isResuming,
    resume: chat.resume,
    pendingConversationRecovery: chat.pendingConversationRecovery,
    resumeConversationRecovery: chat.resumeConversationRecovery,
    recovery: chat.recovery,
    restoreConversation: chat.restoreConversation,
    getRecoveryConfiguration: chat.getRecoveryConfiguration,
    stop: chat.stop,
    state: chat.state,
    setState: chat.setState,
    reload: chat.reload,
    error: chat.error,
    isLoading: chat.isLoading,
    isReceiving: chat.isReceiving,
    isSending: chat.isSending,
    isGenerating: chat.isGenerating,
    isRunningToolCalls: chat.isRunningToolCalls,
    sendingError: chat.sendingError,
    generatingError: chat.generatingError,
    exhaustedRetries: chat.exhaustedRetries,
    lastRunResult: chat.lastRunResult,
    lastRunUsage: chat.lastRunUsage,
    lastRunFinishReason: chat.lastRunFinishReason,
  };

  return { result, message };
}
