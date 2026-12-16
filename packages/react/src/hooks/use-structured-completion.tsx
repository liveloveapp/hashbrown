import {
  Chat,
  type ConversationRecoveryConfiguration,
  type ConversationRecoveryState,
  type ConversationRestoreOptions,
  type ConversationSnapshot,
  type FinishReason,
  type JsonValue,
  type PendingConversationRecovery,
  type PendingInterruptBatch,
  type ResumeConversationRecoveryOptions,
  type ResumeOptions,
  s,
  type TokenUsage,
  type TransportOrFactory,
} from '@hashbrownai/core';
import { useStructuredCompletionWithMessage } from './use-structured-completion-with-message';

/**
 * Options for the `useStructuredCompletion` hook.
 *
 * @public
 * @typeParam Input - The type of the input to predict from.
 * @typeParam Schema - The schema to use for the chat.
 * @typeParam State - The shared agent state owned by the runtime.
 */
export interface UseStructuredCompletionOptions<
  Input,
  Schema extends s.SchemaOutput,
  State = unknown,
  Result = s.InferSchemaOutput<Schema>,
  ValidatorInput = unknown,
> {
  /**
   * The input string to predict from.
   */
  input: Input | null | undefined;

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
   * The initial shared agent state.
   */
  state?: State;

  /**
   * The tools to make available for the chat.
   * default: []
   */
  tools?: Chat.AnyTool[];

  /**
   * The debounce time between sends to the endpoint.
   * default: 150
   */
  debounceTime?: number;

  /**
   * The name of the hook, useful for debugging.
   */
  debugName?: string;

  /**
   * Number of retries if an error is received.
   * default: 0
   */
  retries?: number;

  /**
   * Optional transport override for this hook.
   */
  transport?: TransportOrFactory;

  /**
   * Whether this completion should be treated as UI-generating.
   */
  ui?: boolean;

  /**
   * Optional opaque AG-UI thread identity.
   */
  threadId?: string | undefined;
}

/**
 * The result object-type returned by the `useStructuredCompletion` hook that provides the structured output and state for the completion.
 *
 * @public
 * @typeParam Schema - The schema for the JSON document, preview and completed result.
 * @typeParam State - The shared agent state owned by the runtime.
 */
export interface UseStructuredCompletionResult<
  Schema extends s.SchemaOutput,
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

  /** The current interrupt batch, retained until resume is acknowledged. */
  readonly pendingInterrupts: PendingInterruptBatch | undefined;
  /** Whether the whole resumed interaction is executing. */
  readonly isResuming: boolean;
  /** Submits a complete response batch for the current interruption. */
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
  /** Stops active execution without submitting cancellation answers. */
  stop(clearStreamingMessage?: boolean): void;

  /**
   * The currently visible shared agent state.
   */
  readonly state: State | undefined;

  /**
   * Replaces the shared agent state without starting a generation.
   * @param state - The next shared agent state.
   */
  setState(state: State): void;

  /**
   * Reload the chat, useful for retrying when an error occurs.
   */
  reload: () => boolean;

  /**
   * The error encountered during chat operations, if any.
   */
  error: Error | undefined;

  /**
   * Aggregate loading flag across transport, generation, and tool calls.
   */
  isLoading: boolean;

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
   * Transport/request failure before generation events arrive.
   */
  sendingError: Error | undefined;

  /**
   * Error emitted during generation events.
   */
  generatingError: Error | undefined;

  /**
   * Whether the current request has exhausted retries.
   */
  exhaustedRetries: boolean;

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
}

/**
 * This React hook creates a completion instance that predicts structured data based on input context.
 * The result object contains the predicted structured output and state for monitoring the completion.
 *
 * @public
 * @typeParam Input - The type of the input to predict from.
 * @typeParam Schema - The schema to use for the chat.
 * @typeParam State - The shared agent state owned by the runtime.
 * @remarks
 * The `useStructuredCompletion` hook provides functionality for predicting structured data based on input context. This is particularly useful for:
 * - Smart form field suggestions
 * - Context-aware recommendations
 * - Predictive UI generation
 * - Intelligent defaults
 *
 * @returns An object containing the predicted structured output and completion state.
 *
 * @example
 * In this example, the LLM will predict a color palette based on a given theme or mood.
 * ```tsx
 * const { preview, result } = useStructuredCompletion({
 *   system: `Predict a color palette based on the given mood or theme. For example,
 *   if the theme is "Calm Ocean", suggest appropriate colors.`,
 *   input: theme,
 *   schema: s.object('Color Palette', {
 *     colors: s.array(
 *       'The colors in the palette',
 *       s.string('Hex color code')
 *     )
 *   })
 * });
 * ```
 */
export function useStructuredCompletion<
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
): UseStructuredCompletionResult<Schema, State, Result> {
  return useStructuredCompletionWithMessage(options).result;
}
