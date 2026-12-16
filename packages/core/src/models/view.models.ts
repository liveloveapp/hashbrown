/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Metadata, ReasoningMessage } from '@ag-ui/core';
import { s } from '../schema';
import { JsonValue, Prettify } from '../utils';

/**
 * @public
 */
export type Middleware = (
  fetchInit: RequestInit,
) => RequestInit | Promise<RequestInit>;

/**
 * A local failure while validating decoded tool arguments. Only the fixed
 * error message is sent to the model. Issues are available in memory.
 * @public
 */
export class ToolValidationError extends Error {
  readonly #issues: readonly s.ValidationIssue[];
  /** Create a rejection that keeps validation issues out of provider history. */
  constructor(issues: readonly s.ValidationIssue[]) {
    super('Invalid tool arguments.');
    this.#issues = issues;
  }
  /** Field paths and messages reported before the handler could run. */
  get issues(): readonly s.ValidationIssue[] {
    return this.#issues;
  }
}

/**
 * A client tool. Args describes the JSON on the recorded call. HandlerArgs
 * describes the validated value passed to the handler.
 * @public
 */
export type Tool<Name, Args, Result, HandlerArgs = Args> = {
  /** Type-only marker for the original argument shape. */
  readonly '~args'?: Args;
  name: Name;
  description: string;
  schema: s.SchemaInput;
  handler: (input: HandlerArgs, abortSignal: AbortSignal) => Promise<Result>;
};

/**
 * @public
 */
export type AnyTool = Tool<string, any, any>;

/**
 * A message the user sent.
 *
 * @public
 */
export type UserMessage = {
  /** The canonical AG-UI message id. Stable for the life of the message. */
  readonly id: string;
  /**
   * The subagent invocation that produced this message or requested this call.
   * Calls inherit their enclosing assistant's owner when omitted.
   */
  readonly subagentRunId?: string;
  role: 'user';
  content: JsonValue;
};

/** The JSON fields available before a tool call has settled.
 * @public
 */
export type PendingToolArgs<T> = unknown extends T
  ? T
  : T extends object
    ? { [K in keyof T]?: PendingToolArgs<T[K]> }
    : T;

/**
 * @public
 */
export type ToolCall<ToolUnion extends AnyTool> = Prettify<
  ToolUnion extends Tool<infer Name, infer Json, infer Result, infer Input>
    ? | {
          /**
           * The subagent invocation that produced this message or requested this call.
           * Calls inherit their enclosing assistant's owner when omitted.
           */
          readonly subagentRunId?: string;
          /**
           * The subagent invocation that produced the result. An absent owner means
           * the parent when a result exists; a pending call has no result provenance yet.
           */
          readonly resultSubagentRunId?: string;
          role: 'tool';
          status: 'done';
          name: Name;
          /** Original JSON, before local validation or transformation. */
          args: '~args' extends keyof ToolUnion ? Json : Input;
          result: PromiseSettledResult<Result>;
          toolCallId: string;

          /**
           * Opaque provider continuation data preserved across AG-UI runs.
           * Hashbrown does not inspect or display this value.
           */
          encryptedValue?: string;

          /** Provider metadata preserved across AG-UI runs. */
          metadata?: Metadata;
        }
      | {
          /**
           * The subagent invocation that produced this message or requested this call.
           * Calls inherit their enclosing assistant's owner when omitted.
           */
          readonly subagentRunId?: string;
          /**
           * The subagent invocation that produced the result. An absent owner means
           * the parent when a result exists; a pending call has no result provenance yet.
           */
          readonly resultSubagentRunId?: string;
          role: 'tool';
          status: 'pending';
          name: Name;
          /** Streaming JSON can be absent or incomplete until the call settles. */
          args: PendingToolArgs<
            '~args' extends keyof ToolUnion ? Json : Input
          > | null;
          toolCallId: string;
          progress?: number;

          /**
           * Opaque provider continuation data preserved across AG-UI runs.
           * Hashbrown does not inspect or display this value.
           */
          encryptedValue?: string;

          /** Provider metadata preserved across AG-UI runs. */
          metadata?: Metadata;
        }
    : never
>;

/**
 * @public
 */
export type AnyToolCall = ToolCall<AnyTool>;

/**
 * A source a server tool call produced, such as a web page a search found.
 * Citations in an answer refer to a source by its `id`.
 *
 * @public
 */
export type ServerToolCallSource = {
  id: string;
  kind: 'url' | 'file' | 'document' | 'record';
  title: string;
  href?: string;
  snippet?: string;
  fileId?: string;
  containerId?: string;
  /** Whether the answer cited this source. */
  cited?: boolean;
};

/**
 * A reference from an answer to one of its sources.
 *
 * @public
 */
export type Citation = {
  /** The `id` of the `Chat.ServerToolCallSource` being cited. */
  sourceId: string;
  /** The cited text, the most reliable anchor into the answer. */
  quote?: string;
  /** Index of the text block the citation belongs to. */
  block?: number;
  /** Character span, present only when the provider gives true offsets. */
  start?: number;
  end?: number;
};

/**
 * Attribution a provider requires an app to show with an answer, such as
 * Google's search suggestions.
 *
 * @public
 */
export type Attribution = {
  provider: 'google';
  kind: 'search-suggestions' | 'maps';
  /** Provider-rendered markup, to be shown verbatim. */
  html?: string;
  widgetToken?: string;
  /**
   * Always true: show it unmodified, adjacent to the answer, at full width,
   * without link tracking.
   */
  mustRender: true;
};

/**
 * How a settled server tool call ended. Interruption records an incomplete
 * execution; retry records feedback for another attempt. Neither implies success.
 *
 * @public
 */
export type ServerToolCallOutcome =
  'success' | 'failure' | 'denied' | 'cancelled' | 'interrupted' | 'retried';

/**
 * A tool call the agent server executes itself, surfaced for display only.
 *
 * Hashbrown never runs these: the client has no tool of that name. The
 * arguments resolve as they stream, so a renderer can paint from them before
 * the call finishes. `status` is `inProgress` while argument deltas arrive,
 * `executing` once the arguments are complete and no result has arrived, and
 * `complete` once the server reports the result.
 *
 * @public
 */
export type ServerToolCall = {
  /**
   * The subagent invocation that produced this message or requested this call.
   * Calls inherit their enclosing assistant's owner when omitted.
   */
  readonly subagentRunId?: string;
  /**
   * The subagent invocation that produced the result. An absent owner means
   * the parent when a result exists; a pending call has no result provenance yet.
   */
  readonly resultSubagentRunId?: string;

  toolCallId: string;
  name: string;
  status: 'inProgress' | 'executing' | 'complete';
  /** The arguments resolved so far, or `null` before any JSON has parsed. */
  args: JsonValue | null;
  /** The server's result, present once `status` is `complete`. */
  result?: PromiseSettledResult<unknown>;
  progress?: number;

  /**
   * Opaque provider continuation data preserved across AG-UI runs.
   * Hashbrown does not inspect or display this value.
   */
  encryptedValue?: string;

  /** Provider metadata preserved across AG-UI runs. */
  metadata?: Metadata;

  /**
   * How the call ended. Absent while it runs. A call that failed, was denied
   * or was cancelled is `complete` with the matching outcome, even when the
   * server sent no result.
   */
  outcome?: ServerToolCallOutcome;

  /** A short human-readable description of what the call is doing or did. */
  label?: string;

  /** A generic icon name for the call, such as `search`. */
  icon?: string;

  /**
   * `provider` when the model provider ran the tool itself (for example web
   * search), `server` when the agent server did. A provider call is never
   * dispatched to a client tool, even one with the same name.
   */
  kind?: 'server' | 'provider';

  /** The provider built-in tool this call ran, such as `web_search`. */
  builtin?: string;

  /** The queries the call ran, such as search terms. */
  queries?: readonly string[];

  /** The sources the call produced. */
  sources?: readonly ServerToolCallSource[];

  /** Why the call failed. */
  error?: { message: string; code?: string };

  /**
   * Epoch milliseconds when the call started and, once it ended, settled.
   * Absent when neither time is known.
   */
  timing?: { startedAt: number; settledAt?: number };

  /** The id of the tool call that spawned this one, when nested. */
  parentToolCallId?: string;
};

/**
 * Validation state for a single structured answer.
 * @public
 */
export type Validation<Result> =
  | { readonly status: 'idle' }
  | { readonly status: 'validating' }
  | { readonly status: 'valid'; readonly value: Result }
  | {
      readonly status: 'invalid';
      readonly issues: readonly s.ValidationIssue[];
    };

/**
 * The JSON sent by the model, its display value and the accepted application value.
 * @public
 */
export type StructuredAnswer<Json, Preview, Result> = {
  readonly json: Json | undefined;
  readonly preview: Preview | undefined;
} & (
  | {
      readonly result: Result;
      readonly validation: Extract<Validation<Result>, { status: 'valid' }>;
    }
  | {
      readonly result: undefined;
      readonly validation: Exclude<Validation<Result>, { status: 'valid' }>;
    }
);

/**
 * A structured assistant retains the original id, tools and annotations.
 * @public
 */
export type StructuredAssistantMessage<
  Json,
  Preview,
  Result,
  Tools extends AnyTool,
> = Omit<AssistantMessage<never, Tools>, 'content'> &
  StructuredAnswer<Json, Preview, Result>;

/**
 * A message in a structured chat. Narrow by role to read the assistant's answer.
 * @public
 */
export type StructuredMessage<Json, Preview, Result, Tools extends AnyTool> =
  | UserMessage
  | StructuredAssistantMessage<Json, Preview, Result, Tools>
  | ActivityMessage
  | ErrorMessage;

/**
 * @public
 */
export interface AssistantMessage<Output, ToolUnion extends AnyTool> {
  /**
   * The canonical AG-UI message id. It is the same while the message streams
   * and after it is committed.
   */
  readonly id: string;
  /**
   * The subagent invocation that produced this message or requested this call.
   * Calls inherit their enclosing assistant's owner when omitted.
   */
  readonly subagentRunId?: string;
  role: 'assistant';
  content?: Output;
  toolCalls: ToolCall<ToolUnion>[];

  /**
   * Tool calls the agent server executed itself, in the order the model made
   * them, as `ServerToolCall` records. Present only when the message carries
   * at least one.
   */
  readonly serverToolCalls?: readonly ServerToolCall[];

  /** Which sources the answer cites, and where. */
  readonly citations?: readonly Citation[];

  /** Sources the answer drew on that came with no tool call. */
  readonly sources?: readonly ServerToolCallSource[];

  /** Attribution the provider requires an app to show with the answer. */
  readonly attribution?: readonly Attribution[];

  /**
   * Opaque provider continuation data preserved across AG-UI runs.
   * Hashbrown does not inspect or display this value.
   */
  encryptedValue?: string;

  /** Provider metadata preserved across AG-UI runs. */
  metadata?: Metadata;

  /**
   * Human-readable reasoning. When `reasoningDetails` is present, this value
   * is derived from the ordered records' nonempty content.
   */
  reasoning?: string;

  /**
   * Ordered AG-UI reasoning records, including opaque continuation data such
   * as encrypted values, subagent run IDs, and metadata. When present, these
   * records take precedence over `reasoning`.
   */
  readonly reasoningDetails?: readonly Readonly<ReasoningMessage>[];
}

/**
 * A synthetic message describing a failed run. It has no id because it is
 * never part of the canonical AG-UI history.
 *
 * @public
 */
export type ErrorMessage = {
  role: 'error';
  content: string;
};

/**
 * What an activity message belongs to, recorded when the activity first
 * arrived. Activities restored through `setMessages`, initial `messages` or a
 * `MESSAGES_SNAPSHOT` get links recomputed from their position; incoming links
 * are never trusted.
 *
 * @public
 */
export type ActivityLinks = {
  /** The run that delivered the activity. */
  runId?: string;
  /** The assistant message open when the activity first arrived. */
  assistantMessageId?: string;
  /** The most recent tool call (client or server) in that run when it arrived. */
  toolCallId?: string;
  /** The subagent invocation that produced the activity. */
  subagentRunId?: string;
};

/**
 * An AG-UI activity: display material an agent streams alongside its answer,
 * such as a plan, a progress report or a generated surface. Activity messages
 * sit in the message list where they arrived and are never sent back to the
 * agent.
 *
 * @public
 */
export type ActivityMessage = {
  role: 'activity';
  /** The AG-UI activity message id. */
  id: string;
  /** Producer-defined kind, e.g. 'plan', 'progress', 'a2ui-surface'. */
  activityType: string;
  /** Untyped payload; the app narrows it by `activityType`. */
  content: Readonly<Record<string, unknown>>;
  /** Provider metadata, preserved. */
  metadata?: Metadata;
  /** What this activity belongs to, recorded when it first arrived. */
  links: ActivityLinks;
};

/**
 * @public
 */
export type Message<Output, Tools extends AnyTool> =
  | UserMessage
  | AssistantMessage<Output, Tools>
  | ErrorMessage
  | ActivityMessage;

/**
 * @public
 */
export type AnyMessage = Message<string | object, AnyTool>;

/**
 * A user message as an app supplies it, for example to `sendMessage`. The
 * `id` is optional: Hashbrown keeps a supplied id and mints one when absent.
 *
 * @public
 */
export type UserMessageInput = Prettify<
  Omit<UserMessage, 'id'> & {
    /**
     * The canonical AG-UI message id, when the app already has one. Hashbrown
     * mints one when it is absent. Ids must be unique within the thread:
     * `sendMessage` refuses, and does not send, a message whose id (or one of
     * whose tool-call ids) already exists in the message history.
     */
    readonly id?: string;
  }
>;

/**
 * An assistant message as an app supplies it, for example in a saved
 * transcript passed to `setMessages`. The `id` is optional: Hashbrown keeps a
 * supplied id and mints one when absent.
 *
 * @public
 */
export interface AssistantMessageInput<
  Output,
  ToolUnion extends AnyTool,
> extends Omit<AssistantMessage<Output, ToolUnion>, 'id'> {
  /**
   * The canonical AG-UI message id, when the app already has one. Hashbrown
   * mints one when it is absent. Ids must be unique within the thread:
   * `sendMessage` refuses, and does not send, a message whose id (or one of
   * whose tool-call ids) already exists in the message history.
   */
  readonly id?: string;
}

/**
 * An activity message as an app supplies it, for example in a saved
 * transcript passed to `setMessages`. The `id` is required. `links` is
 * optional and, when present, only its `subagentRunId` is kept: the other
 * links are recomputed from the activity's position in the list.
 *
 * @public
 */
export type ActivityMessageInput = Prettify<
  Omit<ActivityMessage, 'links'> & { links?: ActivityLinks }
>;

/**
 * A message as an app supplies it to `setMessages`, initial `messages` or
 * `sendMessage`. It is a `Chat.Message` whose `id` is optional: Hashbrown
 * keeps a supplied id, so a saved transcript restores with the same ids, and
 * mints one only when the id is absent. An `Chat.ActivityMessageInput` keeps
 * its required `id`; its optional `links` are recomputed from position,
 * except `subagentRunId`, which is kept.
 *
 * @public
 */
export type MessageInput<Output, Tools extends AnyTool> =
  | UserMessageInput
  | AssistantMessageInput<Output, Tools>
  | ErrorMessage
  | ActivityMessageInput;

/**
 * Structured history accepts the original JSON in assistant content. Map an
 * assistant view back to JSON before submitting it to another conversation.
 * @public
 */
export type StructuredMessageInput<Json, Tools extends AnyTool> =
  | Exclude<MessageInput<Json, Tools>, { role: 'assistant' }>
  | (AssistantMessageInput<Json, Tools> & {
      readonly json?: never;
      readonly preview?: never;
      readonly result?: never;
      readonly validation?: never;
    });

/**
 * A `Chat.MessageInput` for any output and tool set.
 *
 * @public
 */
export type AnyMessageInput = MessageInput<string | object, AnyTool>;
