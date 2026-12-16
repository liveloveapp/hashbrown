import { structuredUi } from './structured-ui';
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  Resource,
  ResourceStatus,
  runInInjectionContext,
  Signal,
  untracked,
} from '@angular/core';
import {
  Chat,
  type ConversationRecoveryConfiguration,
  type ConversationRecoveryState,
  type ConversationRestoreOptions,
  type ConversationSnapshot,
  createChatRuntime,
  type FinishReason,
  type JsonValue,
  type PendingConversationRecovery,
  type PendingInterruptBatch,
  type ResumeConversationRecoveryOptions,
  type ResumeOptions,
  s,
  type SubagentRun,
  type TokenUsage,
  type TransportOrFactory,
  ɵassertRuntimeMessageSchedulingAllowed,
  ɵstructuredChat,
  ɵstructuredInputs,
  ɵstructuredSchema,
  ɵstructuredShape,
} from '@hashbrownai/core';
import { ɵinjectDevelopmentCollector } from '../growth/collector';
import { ɵinjectHashbrownConfig } from '../providers/provide-hashbrown.fn';
import { readReactiveOption, toNgSignal } from '../utils/signals';
import { ReactiveOption } from '../utils/types';
import { bindToolToInjector } from '../utils/create-tool.fn';
import { createTransport } from '../utils/create-transport.fn';

import {
  createResourceSnapshot,
  createResourceValue,
} from './create-resource-snapshot.fn';

/**
 * A reference to the structured chat resource.
 *
 * @public
 * @typeParam Schema - The schema for the JSON document, preview and completed result.
 * @typeParam Tools - The set of tool definitions available to the chat.
 * @typeParam State - The JSON-compatible state synchronized with the agent.
 */
export interface StructuredChatResourceRef<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
> extends Resource<
  Chat.StructuredMessage<
    s.InferSchemaInput<Schema>,
    s.InferPreview<Schema>,
    Result,
    Tools
  >[]
> {
  /** Complete model JSON before transformations. */
  readonly json: Signal<s.InferSchemaInput<Schema> | undefined>;
  /** Latest display value, including partial results. */
  readonly preview: Signal<s.InferPreview<Schema> | undefined>;
  /** Value accepted by the schema. */
  readonly result: Signal<Result | undefined>;
  /** Validation state for the current answer. */
  readonly validation: Signal<Chat.Validation<Result>>;
  /** Validate a completed historical answer without replaying tools. */
  validateMessage(id: string): Promise<void>;

  /** The currently visible shared agent state. */
  readonly state: Signal<State | undefined>;
  /** Observed native subagent invocations in the current conversation. */
  readonly subagents: Signal<readonly SubagentRun[]>;
  /** The complete pending interrupt batch, including while claimed. */
  readonly pendingInterrupts: Signal<PendingInterruptBatch | undefined>;
  /** Whether the resumed interaction is still running. */
  readonly isResuming: Signal<boolean>;
  /** Submit a complete response batch to resume the interrupted interaction. */
  resume(options: ResumeOptions): void;

  /** The inert browser recovery batch awaiting explicit settlement. */
  readonly pendingConversationRecovery: Signal<
    PendingConversationRecovery | undefined
  >;

  /**
   * Explicitly settle every recovered browser call and protected decision.
   * @param options - The complete outcomes and decisions for the current recovery batch.
   */
  resumeConversationRecovery(options: ResumeConversationRecoveryOptions): void;

  /** The local recovery revision and whether an explicit restore is required. */
  readonly recovery: Signal<ConversationRecoveryState>;

  /** Read owned trusted request configuration for an authenticated recovery lookup. */
  getRecoveryConfiguration(): ConversationRecoveryConfiguration;

  /**
   * Atomically restore idle conversation history without scheduling work.
   * @param snapshot - The canonical history and optional shared state and interrupts.
   * @param options - The local revision captured before the recovery lookup.
   */
  restoreConversation(
    snapshot: ConversationSnapshot<State>,
    options: ConversationRestoreOptions,
  ): void;

  /** Replace shared agent state without starting a generation. */
  setState(state: State): void;
  /**
   * Indicates whether the underlying chat call is currently sending a message.
   */
  isSending: Signal<boolean>;
  /**
   * Indicates whether the chat is generating assistant output.
   */
  isGenerating: Signal<boolean>;
  /**
   * Whether the resource is currently receiving a response from the model.
   */
  isReceiving: Signal<boolean>;
  /**
   * Whether the chat is running tool calls.
   */
  isRunningToolCalls: Signal<boolean>;
  /**
   * Aggregate loading flag across transport, generation, and tool calls.
   */
  isLoading: Signal<boolean>;
  /** Transport/request error before generation events arrive. */
  sendingError: Signal<Error | undefined>;
  /** Error emitted during generation events. */
  generatingError: Signal<Error | undefined>;
  /**
   * The return value the agent attached to the last run that completed
   * (AG-UI's `RUN_FINISHED.result`), or `undefined` when it attached none.
   * Cleared when the next run starts. Interrupted, cancelled, and failed
   * runs never set it.
   */
  lastRunResult: Signal<JsonValue | undefined>;

  /**
   * The token usage of the last run that completed (AG-UI's
   * `RUN_FINISHED.usage`), one entry per provider and model, or `undefined`
   * when the server reported none. Cleared when the next run starts, so a turn
   * that calls tools reports only its final run.
   */
  lastRunUsage: Signal<readonly TokenUsage[] | undefined>;

  /**
   * Why the model stopped in the last run that completed, such as `length`
   * when the answer was cut off by a token limit, or `undefined` when the
   * server did not say. Cleared when the next run starts.
   */
  lastRunFinishReason: Signal<FinishReason | undefined>;
  /**
   * Send a new user message to the chat.
   *
   * @param message - The user message to send.
   */
  sendMessage: (message: Chat.UserMessageInput) => void;

  /**
   * Cause current messages to be resent.  Can be used after an error in chat.
   */
  resendMessages: () => void;

  /**
   * Update the chat messages.
   *
   * @param messages - The new array of chat messages.
   */
  setMessages: (
    messages: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>[],
  ) => void;

  /**
   * Remove the last assistant response and re-send the previous user message. Returns true if a reload was performed.
   *
   * @returns Whether the resource was reloaded.
   */
  reload: () => boolean;

  /**
   * Stops any currently-streaming message.
   *
   * @param clearStreamingMessage - Whether the currently-streaming message should be removed from state.
   */
  stop: (clearStreamingMessage?: boolean) => void;
  lastAssistantMessage: Signal<
    | Chat.StructuredAssistantMessage<
        s.InferSchemaInput<Schema>,
        s.InferPreview<Schema>,
        Result,
        Tools
      >
    | undefined
  >;
}

/**
 * Options for the structured chat resource.
 *
 * @public
 * @typeParam Schema - The schema that defines assistant output.
 * @typeParam Tools - The set of tool definitions available to the chat.
 * @typeParam State - The JSON-compatible state synchronized with the agent.
 */
export interface StructuredChatResourceOptions<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
> {
  /**
   * The system prompt to use for the structured chat resource.
   */
  system: ReactiveOption<string>;

  /**
   * The schema to use for the structured chat resource. Pass a signal to
   * change it after creation; the next request uses the latest schema.
   */
  schema: ReactiveOption<Schema>;
  /** Validate the completed Skillet value. */
  validator?: s.ValidatorFor<Schema, Result, ValidatorInput>;

  /**
   * The tools to use for the structured chat resource.
   */
  tools?: Tools[];

  /**
   * The initial messages for the structured chat resource.
   */
  messages?: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>[];

  /** The initial shared agent state. */
  state?: State;

  /**
   * The debug name for the structured chat resource.
   */
  debugName?: string;

  /**
   * The debounce time for the structured chat resource.
   */
  debounce?: number;

  /**
   * The number of retries for the structured chat resource.
   */
  retries?: number;

  /**
   * The API URL to use for the structured chat resource.
   */
  apiUrl?: ReactiveOption<string>;

  /**
   * Custom transport override for the structured chat resource.
   */
  transport?: TransportOrFactory;
  /**
   * Whether this structured chat is generating UI content.
   */
  ui?: boolean;

  /**
   * Optional opaque AG-UI thread identity.
   */
  threadId?: ReactiveOption<string | undefined>;
}

/**
 * Creates a structured chat resource.
 *
 * @public
 * @param options - The options for the structured chat resource.
 * @returns The structured chat resource.
 * @typeParam Schema - The schema that defines assistant output.
 * @typeParam Tools - The set of tool definitions available to the chat.
 * @typeParam State - The JSON-compatible state synchronized with the agent.
 */
export function structuredChatResource<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
>(
  options: StructuredChatResourceOptions<
    Schema,
    Tools,
    State,
    Result,
    ValidatorInput
  >,
): StructuredChatResourceRef<Schema, Tools, State, Result> {
  const config = ɵinjectHashbrownConfig();
  const injector = inject(Injector);
  const destroyRef = inject(DestroyRef);
  const baseUrl = computed(() =>
    options.apiUrl !== undefined
      ? readReactiveOption(options.apiUrl)
      : config.baseUrl,
  );
  const resolveTransport = computed(() =>
    createTransport({
      transport: options.transport ?? config.transport,
      readBaseUrl: baseUrl,
      createMiddleware: () =>
        config.middleware?.map((middleware): Chat.Middleware => {
          return (requestInit) =>
            runInInjectionContext(injector, () => middleware(requestInit));
        }),
    }),
  );
  const collector = ɵinjectDevelopmentCollector();
  const readSchema = () =>
    ɵstructuredSchema(readReactiveOption(options.schema), options.validator);
  const initial = untracked(readSchema);
  const wire = ɵstructuredShape(initial);
  const runtime = createChatRuntime<
    s.HashbrownType,
    Tools,
    s.InferSchemaInput<Schema>,
    State
  >({
    system: readReactiveOption(options.system),
    state: options.state,
    messages: ɵstructuredInputs(options.messages ?? []),
    tools: options.tools?.map((tool) => bindToolToInjector(tool, injector)),
    responseSchema: wire,
    debugName: options.debugName,
    debounce: options.debounce,
    retries: options.retries,
    transport: resolveTransport(),
    ui: options.ui ?? false,
    threadId:
      options.threadId !== undefined
        ? readReactiveOption(options.threadId)
        : undefined,
  });
  const detach = collector.attach(runtime);

  let previousThreadId =
    options.threadId !== undefined
      ? readReactiveOption(options.threadId)
      : undefined;
  const projection = ɵstructuredChat<Schema, Tools, State, Result>(
    runtime,
    initial,
    structuredUi in options,
  );
  let appliedSchema = untracked(() => readReactiveOption(options.schema));
  let appliedSchemaKey = JSON.stringify(s.toJsonSchema(wire));
  function syncSchema(schema: Schema) {
    if (schema === appliedSchema) return;
    const effective = ɵstructuredSchema(schema, options.validator);
    const responseSchema = ɵstructuredShape(effective);
    const key = JSON.stringify(s.toJsonSchema(responseSchema));
    if (key !== appliedSchemaKey) runtime.updateOptions({ responseSchema });
    appliedSchema = schema;
    appliedSchemaKey = key;
    projection.configure(effective);
  }
  const schemaEffect = effect(() => {
    const schema = readReactiveOption(options.schema);
    untracked(() => syncSchema(schema));
  });
  const syncLatestSchema = () =>
    syncSchema(untracked(() => readReactiveOption(options.schema)));
  const optionsEffect = effect(() => {
    const threadId =
      options.threadId !== undefined
        ? readReactiveOption(options.threadId)
        : undefined;
    const threadChanged = threadId !== previousThreadId;
    previousThreadId = threadId;
    runtime.updateOptions({
      system: readReactiveOption(options.system),
      transport: resolveTransport(),
      ui: options.ui ?? false,
      ...(Object.hasOwn(options, 'threadId') &&
      (threadChanged || threadId !== undefined)
        ? { threadId }
        : {}),
    });
  });

  const disconnect = projection.start();
  const teardown = runtime.start();

  destroyRef.onDestroy(() => {
    disconnect();
    detach();
    teardown();
    optionsEffect.destroy();
    schemaEffect.destroy();
  });

  const view = toNgSignal(projection.signal);
  const rawValue = computed(() => view().messages);
  const validation = computed<Chat.Validation<Result>>(
    () => view().current?.validation ?? { status: 'idle' },
  );
  const subagents = toNgSignal(runtime.subagents);
  const pendingInterrupts = toNgSignal(runtime.pendingInterrupts);
  const isResuming = toNgSignal(runtime.isResuming);
  const state = toNgSignal(
    runtime.state,
    options.debugName && `${options.debugName}.state`,
  );

  const isReceiving = toNgSignal(
    runtime.isReceiving,
    options.debugName && `${options.debugName}.isReceiving`,
  );
  const isSending = toNgSignal(
    runtime.isSending,
    options.debugName && `${options.debugName}.isSending`,
  );
  const isGenerating = toNgSignal(
    runtime.isGenerating,
    options.debugName && `${options.debugName}.isGenerating`,
  );
  const isRunningToolCalls = toNgSignal(
    runtime.isRunningToolCalls,
    options.debugName && `${options.debugName}.isRunningToolCalls`,
  );
  const generatingOrSending = toNgSignal(
    runtime.isLoading,
    options.debugName && `${options.debugName}.isLoading`,
  );
  const runtimeError = toNgSignal(
    runtime.error,
    options.debugName && `${options.debugName}.error`,
  );
  const sendingError = toNgSignal(
    runtime.sendingError,
    options.debugName && `${options.debugName}.sendingError`,
  );
  const generatingError = toNgSignal(
    runtime.generatingError,
    options.debugName && `${options.debugName}.generatingError`,
  );
  const lastAssistantMessage = computed(() => view().last);
  const isLoading = computed(() => generatingOrSending() || view().validating);
  const error = computed(() => view().error ?? runtimeError());
  const lastRunResult = toNgSignal(
    runtime.lastRunResult,
    options.debugName && `${options.debugName}.lastRunResult`,
  );
  const lastRunUsage = toNgSignal(
    runtime.lastRunUsage,
    options.debugName && `${options.debugName}.lastRunUsage`,
  );
  const lastRunFinishReason = toNgSignal(
    runtime.lastRunFinishReason,
    options.debugName && `${options.debugName}.lastRunFinishReason`,
  );
  const status = computed(
    (): ResourceStatus => {
      if (isLoading()) {
        return 'loading';
      }

      if (error()) {
        return 'error';
      }

      const hasAssistantMessage = rawValue().some(
        (message) => message.role === 'assistant',
      );

      if (hasAssistantMessage) {
        return 'resolved';
      }

      return 'idle';
    },
    { debugName: options.debugName && `${options.debugName}.status` },
  );
  const value = createResourceValue(
    rawValue,
    status,
    error,
    options.debugName && `${options.debugName}.value`,
  );
  const snapshot = createResourceSnapshot(
    value,
    status,
    error,
    options.debugName && `${options.debugName}.snapshot`,
  );

  function reload() {
    ɵassertRuntimeMessageSchedulingAllowed(runtime);
    syncLatestSchema();
    return projection.reload();
  }

  function hasValue() {
    return (
      status() !== 'error' &&
      rawValue().some((message) => message.role === 'assistant')
    );
  }

  function sendMessage(message: Chat.UserMessageInput) {
    syncLatestSchema();
    runtime.sendMessage(message);
  }

  function resendMessages() {
    syncLatestSchema();
    runtime.resendMessages();
  }

  function setMessages(
    messages: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>[],
  ) {
    syncLatestSchema();
    runtime.setMessages(ɵstructuredInputs(messages));
  }

  function setState(nextState: State) {
    runtime.setState(nextState);
  }

  function stop(clearStreamingMessage = false) {
    projection.stop(clearStreamingMessage);
  }

  return {
    subagents,
    pendingInterrupts,
    isResuming,
    resume: runtime.resume,
    pendingConversationRecovery: toNgSignal(
      runtime.pendingConversationRecovery,
    ),
    resumeConversationRecovery: runtime.resumeConversationRecovery,
    recovery: toNgSignal(runtime.recovery),
    restoreConversation(snapshot, options) {
      syncLatestSchema();
      runtime.restoreConversation(snapshot, options);
    },
    getRecoveryConfiguration: runtime.getRecoveryConfiguration,
    hasValue: hasValue as any,
    snapshot,
    status,
    state,
    isLoading,
    isGenerating,
    isSending,
    isReceiving,
    isRunningToolCalls,
    reload,
    sendMessage,
    resendMessages,
    stop,
    value,
    error,
    sendingError,
    lastRunResult,
    lastRunUsage,
    lastRunFinishReason,
    generatingError,
    setMessages,
    setState,
    json: computed(() => view().current?.json),
    preview: computed(() => view().current?.preview),
    result: computed(() => view().current?.result),
    validation,
    validateMessage(id: string) {
      syncLatestSchema();
      return projection.validateMessage(id);
    },
    lastAssistantMessage,
  };
}
