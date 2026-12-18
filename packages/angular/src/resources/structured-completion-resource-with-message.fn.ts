/* eslint-disable @typescript-eslint/no-explicit-any */
import { computed, Signal } from '@angular/core';
import { Chat, s } from '@hashbrownai/core';
import { connectCompletionInput } from './completion-input.fn';
import { structuredChatResource } from './structured-chat-resource.fn';

import {
  createResourceSnapshot,
  createResourceValue,
} from './create-resource-snapshot.fn';
import type {
  StructuredCompletionResourceOptions,
  StructuredCompletionResourceRef,
} from './structured-completion-resource.fn';

/**
 * Creates a structured completion resource together with the assistant
 * message its value comes from, so a wrapper such as `uiCompletionResource`
 * can expose that message's canonical id.
 *
 * @internal
 * @param options - The options for the structured completion resource.
 * @returns The resource and the assistant message behind its value, or
 * `null` when there is no value yet.
 */
export function structuredCompletionResourceWithMessage<
  Input,
  Schema extends s.SchemaOutput,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
>(
  options: StructuredCompletionResourceOptions<
    Input,
    Schema,
    State,
    Result,
    ValidatorInput
  >,
): {
  readonly ref: StructuredCompletionResourceRef<Schema, State, Result>;
  readonly message: Signal<Chat.StructuredAssistantMessage<
    s.InferSchemaInput<Schema>,
    s.InferPreview<Schema>,
    Result,
    Chat.AnyTool
  > | null>;
} {
  const { input, debugName, ...chatOptions } = options;
  const resource = structuredChatResource<
    Schema,
    Chat.AnyTool,
    State,
    Result,
    ValidatorInput
  >({ ...chatOptions, debugName });
  connectCompletionInput(input, resource);

  const message = computed(() => {
    const last = resource
      .value()
      .findLast(
        (m) =>
          m.role !== 'activity' &&
          m.role !== 'error' &&
          !m.subagentRunId &&
          (m.role === 'user' ||
            (!m.toolCalls.length &&
              !(m.serverToolCalls?.length && m.preview === undefined))),
      );
    return last?.role === 'assistant' ? last : null;
  });
  const status = resource.status;
  const error = resource.error;
  const isLoading = resource.isLoading;
  const reload = resource.reload;
  const stop = resource.stop;
  const value = createResourceValue(
    computed(() => resource.result() ?? null),
    status,
    error,
    debugName && debugName + '.value',
  );
  const snapshot = createResourceSnapshot(
    value,
    status,
    error,
    debugName && `${debugName}.snapshot`,
  );

  function hasValue() {
    return status() !== 'error' && resource.validation().status === 'valid';
  }
  const ref: StructuredCompletionResourceRef<Schema, State, Result> = {
    json: resource.json,
    preview: resource.preview,
    result: resource.result,
    validation: resource.validation,
    pendingInterrupts: resource.pendingInterrupts,
    isResuming: resource.isResuming,
    resume: resource.resume,
    pendingConversationRecovery: resource.pendingConversationRecovery,
    resumeConversationRecovery: resource.resumeConversationRecovery,
    recovery: resource.recovery,
    restoreConversation: resource.restoreConversation,
    getRecoveryConfiguration: resource.getRecoveryConfiguration,
    state: resource.state,
    setState: resource.setState,
    value,
    snapshot,
    status,
    error,
    isLoading,
    isSending: resource.isSending,
    isGenerating: resource.isGenerating,
    isReceiving: resource.isReceiving,
    isRunningToolCalls: resource.isRunningToolCalls,
    sendingError: resource.sendingError,
    lastRunResult: resource.lastRunResult,
    lastRunUsage: resource.lastRunUsage,
    lastRunFinishReason: resource.lastRunFinishReason,
    generatingError: resource.generatingError,
    reload,
    stop,
    hasValue: hasValue as any,
  };

  return { ref, message };
}
