import { structuredUi } from './structured-ui';
import {
  Chat,
  type ChatRuntime,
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
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { HashbrownContext } from '../hashbrown-provider';
import { useHashbrownSignal } from './use-hashbrown-signal';

/**
 * Options for the `useStructuredChat` hook.
 *
 * @public
 * @typeParam Schema - The schema to use for the chat.
 * @typeParam Tools - The set of tool definitions available to the chat.
 * @typeParam Schema - The schema for the JSON document, preview and completed result.
 * @typeParam State - The shared agent state owned by the runtime.
 */
export interface UseStructuredChatOptions<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
> {
  /**
   * The system message to use for the chat.
   */
  system: string;

  /**
   * The schema to use for the chat.
   */
  schema: Schema;
  /** Validate the completed Skillet value. */
  validator?: s.ValidatorFor<Schema, Result, ValidatorInput>;

  /**
   * The initial messages for the chat.
   * default: 1.0
   */
  messages?: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>[];

  /**
   * The initial shared agent state.
   */
  state?: State;
  /**
   * The tools to make available use for the chat.
   * default: []
   */
  tools?: Tools[];

  /**
   * The debounce time between sends to the endpoint.
   * default: 150
   */
  debounceTime?: number;

  /**
   * Number of retries if an error is received.
   * default: 0
   */
  retries?: number;

  /**
   * The name of the hook, useful for debugging.
   */
  debugName?: string;

  /**
   * Optional transport override for this hook.
   */
  transport?: TransportOrFactory;

  /**
   * Whether this structured chat is expected to produce UI elements.
   */
  ui?: boolean;

  /**
   * Optional opaque AG-UI thread identity.
   */
  threadId?: string | undefined;
}

/**
 * The result object-type returned by the `useStructuredChat` hook that provides functions and state for interacting with the chat.
 *
 * @public
 * @typeParam Schema - The schema for the JSON document, preview and completed result.
 * @typeParam Tools - The set of tool definitions available to the chat.
 * @typeParam State - The shared agent state owned by the runtime.
 */
export interface UseStructuredChatResult<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
> {
  /** Complete model JSON before transformations. */
  readonly json: s.InferSchemaInput<Schema> | undefined;
  /** Latest display value, including partial results. */
  readonly preview: s.InferPreview<Schema> | undefined;
  /** Value accepted by the schema. */
  readonly result: Result | undefined;
  /** Validation state for the current answer. */
  readonly validation: Chat.Validation<Result>;
  /** Validate a completed historical answer without replaying tools. */
  validateMessage(id: string): Promise<void>;

  /**
   * The currently visible shared agent state.
   */
  readonly state: State | undefined;

  /** Observed native subagent invocations in the current conversation. */
  readonly subagents: readonly SubagentRun[];
  /** The complete pending interrupt batch, including while claimed. */
  readonly pendingInterrupts: PendingInterruptBatch | undefined;

  /** Whether the resumed interaction is still running. */
  readonly isResuming: boolean;

  /** Submit a complete response batch to resume the interrupted interaction. */
  resume(options: ResumeOptions): void;

  /** The inert browser recovery batch awaiting explicit settlement. */
  readonly pendingConversationRecovery: PendingConversationRecovery | undefined;

  /**
   * Explicitly settle every recovered browser call and protected decision.
   * @param options - The complete outcomes and decisions for the current recovery batch.
   */
  resumeConversationRecovery(options: ResumeConversationRecoveryOptions): void;

  /** The local recovery revision and whether an explicit restore is required. */
  readonly recovery: ConversationRecoveryState;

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

  /**
   * Replaces the shared agent state without starting a generation.
   * @param state - The next shared agent state.
   */
  setState(state: State): void;

  /**
   * An array of chat messages.
   */
  messages: Chat.StructuredMessage<
    s.InferSchemaInput<Schema>,
    s.InferPreview<Schema>,
    Result,
    Tools
  >[];

  /**
   * Function to update the chat messages.
   * @param messages - The new array of chat messages.
   */
  setMessages: (
    messages: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>[],
  ) => void;

  /**
   * Function to send a new chat message.
   * @param message - The chat message to send.
   */
  sendMessage: (
    message: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>,
  ) => void;

  /**
   * Function to cause current messages to be resent.  Can be used after an error in chat.
   */
  resendMessages: () => void;

  /**
   * Function to stop the chat.
   */
  stop: (clearStreamingMessage?: boolean) => void;

  /**
   * Retry the last assistant response. Returns false if there is no response to replace.
   */
  reload: () => boolean;

  /**
   * The error encountered during chat operations, if any.
   */
  error: Error | undefined;

  /**
   * Whether the chat is receiving a response.
   */
  isReceiving: boolean;

  /**
   * Whether the chat is sending a response.
   */
  isSending: boolean;

  /**
   * Whether the chat is currently generating.
   */
  isGenerating: boolean;

  /**
   * Whether the chat is running tool calls.
   */
  isRunningToolCalls: boolean;

  /**
   * Aggregate loading flag across transport, generation, and tool calls.
   */
  isLoading: boolean;

  /**
   * Whether the current request has exhausted retries.
   */
  exhaustedRetries: boolean;

  /**
   * Transport/request failure before generation events arrive.
   */
  sendingError: Error | undefined;

  /**
   * Error emitted during generation events.
   */
  generatingError: Error | undefined;

  /**
   * The return value the agent attached to the last run that completed
   * (AG-UI's `RUN_FINISHED.result`), or `undefined` when it attached none.
   * Cleared when the next run starts. Interrupted, cancelled, and failed
   * runs never set it.
   */
  lastRunResult: JsonValue | undefined;

  /**
   * The token usage of the last run that completed (AG-UI's
   * `RUN_FINISHED.usage`), one entry per provider and model, or `undefined`
   * when the server reported none. Cleared when the next run starts, so a turn
   * that calls tools reports only its final run.
   */
  lastRunUsage: readonly TokenUsage[] | undefined;

  /**
   * Why the model stopped in the last run that completed, such as `length`
   * when the answer was cut off by a token limit, or `undefined` when the
   * server did not say. Cleared when the next run starts.
   */
  lastRunFinishReason: FinishReason | undefined;

  /**
   * The last assistant message.
   */
  lastAssistantMessage:
    | Chat.StructuredAssistantMessage<
        s.InferSchemaInput<Schema>,
        s.InferPreview<Schema>,
        Result,
        Tools
      >
    | undefined;
}

/**
 * This React hook creates a chat instance used to interact with the LLM.
 * The result object contains functions and state enabling you to send and receive messages and monitor the state of the chat.
 *
 * @public
 * @remarks
 * The `useStructuredChat` hook provides functionality for structured chats. Structured chats are used when you want to use the LLM to generate structured data according to a defined schema. This is particularly useful for:
 * - Generating typed data structures
 * - Creating form responses
 * - Building UI components
 * - Extracting information into a specific format
 *
 * @returns An object containing chat state and functions to interact with the chat.
 *
 * @example
 * In this example, the LLM will respond with a JSON object containing the translations of the input message into English, Spanish, and French.
 * ```tsx
 * const { messages, sendMessage } = useStructuredChat({
 *   system: 'You are a helpful translator that provides accurate translations.',
 *   schema: s.object('Translations', {
 *     english: s.string('English translation'),
 *     spanish: s.string('Spanish translation'),
 *     french: s.string('French translation')
 *   }),
 * });
 * ```
 */
export function useStructuredChat<
  Schema extends s.SchemaOutput,
  Tools extends Chat.AnyTool,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
>(
  options: UseStructuredChatOptions<
    Schema,
    Tools,
    State,
    Result,
    ValidatorInput
  >,
): UseStructuredChatResult<Schema, Tools, State, Result> {
  const config = useContext(HashbrownContext);

  if (!config) {
    throw new Error('HashbrownContext not found');
  }

  const hasThreadId = Object.hasOwn(options, 'threadId');
  const previousThreadOption = useRef({
    present: hasThreadId,
    value: options.threadId,
  });
  const tools: Tools[] = useMemo(
    () => options.tools ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    options.tools ?? [],
  );

  const effective = useMemo(
    () => ɵstructuredSchema(options.schema, options.validator),
    [options.schema, options.validator],
  );
  const wire = useMemo(() => ɵstructuredShape(effective), [effective]);
  const schemaKey = useMemo(() => JSON.stringify(s.toJsonSchema(wire)), [wire]);
  const runtimeRef = useRef<ChatRuntime<
    s.InferSchemaInput<Schema>,
    Tools,
    State
  > | null>(null);
  if (!runtimeRef.current) {
    runtimeRef.current = createChatRuntime<
      s.HashbrownType,
      Tools,
      s.InferSchemaInput<Schema>,
      State
    >({
      system: options.system,
      responseSchema: wire,
      messages: ɵstructuredInputs(options.messages ?? []),
      state: options.state,
      tools,
      debugName: options.debugName,
      debounce: options.debounceTime,
      retries: options.retries,
      transport: options.transport ?? config.transport,
      ui: options.ui ?? false,
      threadId: options.threadId,
    });
  }

  function getRuntime() {
    const instance = runtimeRef.current;

    if (!instance) {
      throw new Error('Chat runtime not found');
    }

    return instance;
  }

  const runtime = runtimeRef.current;
  const [projection] = useState(() =>
    ɵstructuredChat<Schema, Tools, State, Result>(
      runtime,
      effective,
      structuredUi in options,
    ),
  );
  const applied = useRef({ wire, key: schemaKey });
  useEffect(() => {
    projection.configure(effective);
    if (applied.current.key !== schemaKey) {
      applied.current = { wire, key: schemaKey };
      runtime.updateOptions({ responseSchema: wire });
    }
  }, [runtime, projection, effective, schemaKey, wire]);
  useEffect(() => {
    const detach = projection.start();
    const stop = runtime.start();
    return () => {
      detach();
      stop();
    };
  }, [projection, runtime]);
  useEffect(
    () => config.collector.attach(runtime),
    [config.collector, runtime],
  );

  useEffect(() => {
    const threadChanged =
      previousThreadOption.current.present !== hasThreadId ||
      previousThreadOption.current.value !== options.threadId;
    previousThreadOption.current = {
      present: hasThreadId,
      value: options.threadId,
    };
    getRuntime().updateOptions({
      system: options.system,
      responseSchema: applied.current.wire,
      tools,
      debugName: options.debugName,
      debounce: options.debounceTime,
      retries: options.retries,
      transport: options.transport ?? config.transport,
      ui: options.ui ?? false,
      ...(hasThreadId && threadChanged ? { threadId: options.threadId } : {}),
    });
  }, [
    config.transport,
    options.system,
    options.debugName,
    tools,
    options.debounceTime,
    options.retries,
    options.transport,
    options.ui,
    hasThreadId,
    options.threadId,
  ]);

  const view = useSyncExternalStore(
    projection.signal.subscribe,
    projection.signal,
    projection.signal,
  );
  const recovery = useHashbrownSignal(getRuntime().recovery);
  const pendingConversationRecovery = useHashbrownSignal(
    getRuntime().pendingConversationRecovery,
  );
  const subagents = useHashbrownSignal(getRuntime().subagents);
  const pendingInterrupts = useHashbrownSignal(getRuntime().pendingInterrupts);
  const isResuming = useHashbrownSignal(getRuntime().isResuming);
  const state = useHashbrownSignal(runtimeRef.current.state);
  const isReceiving = useHashbrownSignal(runtimeRef.current.isReceiving);
  const isSending = useHashbrownSignal(runtimeRef.current.isSending);
  const isGenerating = useHashbrownSignal(runtimeRef.current.isGenerating);
  const isRunningToolCalls = useHashbrownSignal(
    runtimeRef.current.isRunningToolCalls,
  );
  const isLoading = useHashbrownSignal(runtimeRef.current.isLoading);
  const exhaustedRetries = useHashbrownSignal(
    runtimeRef.current.exhaustedRetries,
  );
  const error = useHashbrownSignal(runtimeRef.current.error);
  const sendingError = useHashbrownSignal(runtimeRef.current.sendingError);
  const generatingError = useHashbrownSignal(
    runtimeRef.current.generatingError,
  );
  const lastRunResult = useHashbrownSignal(runtimeRef.current.lastRunResult);
  const lastRunUsage = useHashbrownSignal(runtimeRef.current.lastRunUsage);
  const lastRunFinishReason = useHashbrownSignal(
    runtimeRef.current.lastRunFinishReason,
  );
  const sendMessage = useCallback(
    (
      message: Chat.StructuredMessageInput<s.InferSchemaInput<Schema>, Tools>,
    ) => {
      getRuntime().sendMessage(ɵstructuredInputs([message])[0]);
    },
    [],
  );

  const stop = projection.stop;
  const resendMessages = useCallback(() => {
    getRuntime().resendMessages();
  }, []);

  const setMessages = useCallback(
    (
      messages: Chat.StructuredMessageInput<
        s.InferSchemaInput<Schema>,
        Tools
      >[],
    ) => {
      getRuntime().setMessages(ɵstructuredInputs(messages));
    },
    [],
  );

  const setState = useCallback((state: State) => {
    getRuntime().setState(state);
  }, []);

  const reload = useCallback(() => {
    ɵassertRuntimeMessageSchedulingAllowed(runtime);
    return projection.reload();
  }, [projection, runtime]);
  return {
    subagents,
    pendingInterrupts,
    isResuming,
    resume: getRuntime().resume,
    pendingConversationRecovery,
    resumeConversationRecovery: getRuntime().resumeConversationRecovery,
    recovery,
    restoreConversation: getRuntime().restoreConversation,
    getRecoveryConfiguration: getRuntime().getRecoveryConfiguration,
    state,
    setState,
    messages: view.messages,
    validateMessage: projection.validateMessage,
    json: view.current?.json,
    preview: view.current?.preview,
    result: view.current?.result,
    validation: view.current?.validation ?? { status: 'idle' },
    stop,
    sendMessage,
    resendMessages,
    setMessages,
    reload,
    error: view.error ?? error,
    isGenerating,
    isReceiving,
    isSending,
    isRunningToolCalls,
    isLoading: isLoading || view.validating,
    exhaustedRetries,
    sendingError,
    generatingError,
    lastRunResult,
    lastRunUsage,
    lastRunFinishReason,
    lastAssistantMessage: view.last,
  };
}
