import { readToolOutcome } from '../models/tool-outcome';
import { mergeToolMetadata } from '../models/tool-metadata';
import { readHistoryDiagnostic } from '../models/history-diagnostics';
import { ɵisCancelledTurnMarker } from '../models/cancelled-turn';
import {
  type AGUIEvent,
  EventType,
  type Message,
  type SystemMessage,
  type ToolMessage,
  type UserMessage,
} from '@ag-ui/core';
import { MessageSchema, UserMessageSchema } from '@ag-ui/core/schemas';
import { Chat } from '../models';
import { completeRunningStep, isProviderToolCall } from '../models/tool-step';
import { s } from '../schema';
import { type JsonValue, resolveWithSchema } from '../utils';
import { readActivityLinks, recomputeActivityLinks } from './ag-ui-activity';
import { cloneAgUiValue } from './ag-ui-json-value';

/** Options used to create stable local canonical message IDs. @internal */
export interface LowerCanonicalMessagesOptions {
  readonly createId: () => string;
}

/**
 * Lowers Hashbrown view messages once at the runtime boundary. A user or
 * assistant message keeps its supplied `id`; `createId` mints one only when
 * the id is absent. An activity message lowers to an AG-UI activity message
 * that keeps only `links.subagentRunId`, as the message's `subagentRunId`;
 * its other links are recomputed from position by the reducer.
 *
 * @internal
 */
export function lowerViewMessagesToAgUi(
  messages: readonly Chat.AnyMessageInput[],
  options: LowerCanonicalMessagesOptions,
): readonly Message[] {
  const lowered = messages.flatMap((message): readonly Message[] => {
    if (message.role === 'error') {
      return [];
    }

    if (message.role === 'activity') {
      return [
        {
          id: message.id,
          role: 'activity',
          activityType: message.activityType,
          content: message.content as Record<string, unknown>,
          ...(typeof message.links?.subagentRunId === 'string'
            ? { subagentRunId: message.links.subagentRunId }
            : {}),
          ...(message.metadata !== undefined
            ? { metadata: message.metadata as Record<string, unknown> }
            : {}),
        },
      ];
    }

    if (message.role === 'user') {
      return [
        {
          id: message.id ?? options.createId(),
          role: 'user',
          ...copySubagentOwner(message),
          content: lowerUserContent(message.content),
        },
      ];
    }

    const id = message.id ?? options.createId();
    const reasoning =
      message.reasoningDetails ??
      (message.reasoning === undefined
        ? []
        : [
            {
              id: options.createId(),
              role: 'reasoning' as const,
              ...copySubagentOwner(message),
              content: message.reasoning,
            },
          ]);
    for (const call of message.toolCalls) {
      if (
        typeof call.subagentRunId === 'string' &&
        call.subagentRunId !== message.subagentRunId
      ) {
        throw new TypeError('Tool call owner must match its assistant owner');
      }
    }
    const toolCalls = message.toolCalls.map((toolCall) => ({
      id: toolCall.toolCallId,
      type: 'function' as const,
      function: {
        name: toolCall.name,
        arguments: JSON.stringify(toolCall.args) ?? 'null',
      },
      ...(toolCall.encryptedValue !== undefined
        ? { encryptedValue: toolCall.encryptedValue }
        : {}),
      ...(toolCall.metadata !== undefined
        ? { metadata: toolCall.metadata }
        : {}),
    }));
    const assistant: Message = {
      id,
      role: 'assistant',
      ...copySubagentOwner(message),
      ...(message.content !== undefined
        ? { content: serializeContent(message.content) }
        : {}),
      ...(toolCalls.length > 0 ? { toolCalls } : {}),
      ...(message.encryptedValue !== undefined
        ? { encryptedValue: message.encryptedValue }
        : {}),
      ...(message.metadata !== undefined ? { metadata: message.metadata } : {}),
    };
    const results = message.toolCalls.flatMap((toolCall): ToolMessage[] => {
      if (toolCall.status !== 'done') {
        return [];
      }

      const content =
        toolCall.result.status === 'rejected'
          ? serializeResult(toolCall.result.reason)
          : serializeResult(toolCall.result.value);
      return [
        {
          id: options.createId(),
          role: 'tool',
          toolCallId: toolCall.toolCallId,
          ...(typeof toolCall.resultSubagentRunId === 'string'
            ? { subagentRunId: toolCall.resultSubagentRunId }
            : {}),
          content,
          ...(toolCall.result.status === 'rejected' ? { error: content } : {}),
        },
      ];
    });

    return [...reasoning, assistant, ...results];
  });

  return ownAgUiMessages(lowered) as readonly Message[];
}

/**
 * Pairs local view projections with the stable IDs assigned during lowering.
 * Activity messages are projected from their canonical records, whose links
 * are recomputed from position, so incoming view links are never trusted.
 *
 * @internal
 */
export function ɵpairViewMessagesWithAgUi(
  messages: readonly Chat.AnyMessageInput[],
  canonicalMessages: readonly Readonly<Message>[],
): AgUiMessageProjection {
  let cursor = 0;
  const linkedMessages = recomputeActivityLinks(canonicalMessages);
  const projectedMessages = messages.flatMap((message) => {
    if (message.role === 'error') {
      return [{ role: 'error' as const, content: message.content }];
    }
    if (message.role === 'activity') {
      const canonical = linkedMessages.find(
        (candidate): candidate is ActivitySource =>
          candidate.role === 'activity' && candidate.id === message.id,
      );
      // Lowering keeps activity ids, so the canonical record is always found.
      return canonical ? [projectActivity(canonical)] : [];
    }
    const internal = Chat.helpers.toInternalMessagesFromView(message);
    if (internal.length === 0) return internal;
    const role = message.role;
    const canonical = canonicalMessages.find(
      (candidate, index) => index >= cursor && candidate.role === role,
    );
    if (!canonical) return internal;
    cursor = canonicalMessages.indexOf(canonical) + 1;
    return internal.map((value) =>
      Chat.helpers.ɵwithInternalMessageId(value, canonical.id),
    );
  });
  return {
    messages: projectedMessages,
    toolCalls: Chat.helpers.toInternalToolCallsFromView([...messages]),
  };
}

/** Clones and freezes untrusted canonical history. @internal */
export function ownAgUiMessages(
  messages: readonly Message[],
): readonly Readonly<Message>[] {
  if (!Array.isArray(messages)) {
    throw new TypeError('canonical message history must be an array');
  }

  return cloneAgUiValue(
    messages,
    '$',
    new Set<object>(),
  ) as readonly Readonly<Message>[];
}

export { ɵownAgUiJsonValue } from './ag-ui-json-value';

/**
 * Owns one remote AG-UI snapshot before it fan-outs through the reducer tree.
 * Invalid snapshots retain their validation error so every slice can reject
 * the same transport input without repeating ownership work.
 *
 * @internal
 */
export function ɵprepareAgUiMessageEvent(event: AGUIEvent): AGUIEvent {
  if (event.type !== EventType.MESSAGES_SNAPSHOT) {
    return event;
  }

  try {
    return Object.freeze({
      ...event,
      ɵnormalizedMessages: ɵownValidatedAgUiMessages(event.messages),
    }) as AGUIEvent;
  } catch (error) {
    return Object.freeze({
      ...event,
      ɵsnapshotError:
        error instanceof Error ? error : new Error('Invalid AG-UI snapshot'),
    }) as AGUIEvent;
  }
}

/** Reads an owned snapshot or applies the direct-reducer safety fallback. @internal */
export function ɵreadAgUiMessageSnapshot(
  event: Extract<AGUIEvent, { type: EventType.MESSAGES_SNAPSHOT }>,
): readonly Readonly<Message>[] {
  const prepared = event as typeof event & {
    readonly ɵnormalizedMessages?: readonly Readonly<Message>[];
    readonly ɵsnapshotError?: Error;
  };
  if (prepared.ɵsnapshotError) {
    throw prepared.ɵsnapshotError;
  }
  return (
    prepared.ɵnormalizedMessages ?? ɵownValidatedAgUiMessages(event.messages)
  );
}

/** Owns canonical history; only a tool result may share its own call ID. @internal */
export function ɵownValidatedAgUiMessages(
  messages: readonly Message[],
): readonly Readonly<Message>[] {
  const owned = ownAgUiMessages(messages);
  const ids = new Set<string>();
  const messageIds = new Set<string>();
  const toolCalls = new Set<string>();
  const toolResults: readonly Extract<Message, { role: 'tool' }>[] =
    owned.filter(
      (message): message is Extract<Message, { role: 'tool' }> =>
        message.role === 'tool',
    );
  for (const [index, message] of owned.entries()) {
    validateAgUiMessage(message, index);
    const correlatedToolResult =
      message.role === 'tool' &&
      message.id === message.toolCallId &&
      toolCalls.has(message.toolCallId);
    if (
      messageIds.has(message.id) ||
      (ids.has(message.id) && !correlatedToolResult)
    ) {
      throw new Error(`AG-UI message ID ${message.id} is duplicated`);
    }
    messageIds.add(message.id);
    ids.add(message.id);
    if (message.role !== 'assistant') continue;
    for (const [toolIndex, toolCall] of (message.toolCalls ?? []).entries()) {
      if (ids.has(toolCall.id)) {
        throw new Error(
          `AG-UI tool call ID ${toolCall.id} conflicts with a message ID`,
        );
      }
      if (toolCalls.has(toolCall.id)) {
        throw new Error(`AG-UI tool call ID ${toolCall.id} is duplicated`);
      }
      ids.add(toolCall.id);
      toolCalls.add(toolCall.id);
      validateToolCall(toolCall, index, toolIndex);
    }
  }
  for (const result of toolResults) {
    if (!toolCalls.has(result.toolCallId)) {
      throw new Error(
        `AG-UI tool result ${result.id} references unknown tool call ${result.toolCallId}`,
      );
    }
  }
  return owned;
}

/**
 * Verifies that an already-owned canonical fragment can be appended to an
 * already-validated history without reusing a message or tool-call ID.
 *
 * @internal
 */
export function ɵassertAgUiMessageAppendCompatibility(
  messages: readonly Readonly<Message>[],
  appended: readonly Readonly<Message>[],
): void {
  ɵappendAgUiCanonicalIds(ɵindexAgUiCanonicalIds(messages), appended);
}

/** Validates one owned canonical message against the installed AG-UI protocol. @internal */
function validateAgUiMessage(message: Readonly<Message>, index: number): void {
  const parsed = MessageSchema.safeParse(message);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.length ? `.${issue.path.join('.')}` : '';
    throw new TypeError(
      `Invalid AG-UI message[${index}]${path}: ${issue?.message ?? 'invalid structure'}`,
    );
  }
  if (!isNonemptyString(message.id)) {
    throw new TypeError(
      `Invalid AG-UI message[${index}].id: expected nonempty string`,
    );
  }
}

/** Validates the stricter identity fields of an owned assistant tool call. @internal */
function validateToolCall(
  toolCall: NonNullable<
    Extract<Message, { role: 'assistant' }>['toolCalls']
  >[number],
  messageIndex: number,
  toolIndex: number,
): void {
  const prefix = `AG-UI message[${messageIndex}].toolCalls[${toolIndex}]`;
  if (!isNonemptyString(toolCall.id)) {
    throw new TypeError(`${prefix}.id must be a nonempty string`);
  }
  if (!isNonemptyString(toolCall.function.name)) {
    throw new TypeError(`${prefix}.function.name must be a nonempty string`);
  }
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Creates or updates the app-owned system overlay without changing its ID. @internal */
export function createSystemMessage(
  id: string,
  content: string,
): Readonly<SystemMessage> {
  return ownAgUiMessages([
    { id, role: 'system', content },
  ])[0] as Readonly<SystemMessage>;
}

/**
 * Applies one system overlay to synchronized history without duplication.
 * An empty configured overlay removes only its matching stable ID; an absent
 * overlay leaves synchronized history unchanged.
 *
 * @internal
 */
export function applySystemMessageOverlay(
  messages: readonly Readonly<Message>[],
  systemMessage: Readonly<SystemMessage> | undefined,
): readonly Readonly<Message>[] {
  if (!systemMessage) {
    return messages;
  }

  if (!systemMessage.content) {
    const cleared = messages.filter(
      (message) => message.id !== systemMessage.id,
    );
    return cleared.length === messages.length
      ? messages
      : Object.freeze(cleared);
  }

  if (!messages.some((message) => message.id === systemMessage.id)) {
    return Object.freeze([systemMessage, ...messages]);
  }

  let inserted = false;
  return Object.freeze(
    messages.flatMap((message) => {
      if (message.id !== systemMessage.id) {
        return [message];
      }

      if (inserted) {
        return [];
      }

      inserted = true;
      return [systemMessage];
    }),
  );
}

/** The Hashbrown compatibility projection of canonical AG-UI history. @internal */
export interface AgUiMessageProjection {
  readonly messages: readonly Chat.Internal.Message[];
  readonly toolCalls: readonly Chat.Internal.ToolCall[];
}

/** A structural-sharing cache for one canonical AG-UI history projection. @internal */
export interface ɵAgUiMessageProjectionCache {
  readonly canonicalMessages: readonly Readonly<Message>[];
  readonly canonicalIds: ɵAgUiCanonicalIdIndex;
  readonly toolsByName: Readonly<Record<string, Chat.Internal.Tool>>;
  readonly responseSchema: s.HashbrownType | undefined;
  readonly projection: AgUiMessageProjection;
  readonly entries: readonly ɵAgUiMessageProjectionEntry[];
  readonly messageSources: Readonly<
    Record<string, ɵAgUiCanonicalMessageSource>
  >;
  readonly toolCallSources: Readonly<
    Record<string, ɵAgUiCanonicalToolCallSource>
  >;
}

/** Canonical source references used to retain local message projections. @internal */
export interface ɵAgUiCanonicalMessageSource {
  readonly message: Readonly<Extract<Message, { role: 'assistant' | 'user' }>>;
  readonly reasoning: readonly Readonly<
    Extract<Message, { role: 'reasoning' }>
  >[];
}

/** Canonical source references used to retain local tool-call decorations. @internal */
export interface ɵAgUiCanonicalToolCallSource {
  readonly toolCall: NonNullable<
    Extract<Message, { role: 'assistant' }>['toolCalls']
  >[number];
  readonly result: Readonly<Extract<Message, { role: 'tool' }>> | undefined;
}

type ActivitySource = Readonly<Extract<Message, { role: 'activity' }>>;

/**
 * Projects a canonical activity record into the internal model, exposing the
 * links Hashbrown recorded on it. Content and metadata are deep-frozen in
 * canonical history, so they are shared rather than cloned.
 */
function projectActivity(
  source: ActivitySource,
): Chat.Internal.ActivityMessage {
  return {
    id: source.id,
    role: 'activity',
    activityType: source.activityType,
    content: source.content as Readonly<Record<string, unknown>>,
    ...(source.metadata !== undefined ? { metadata: source.metadata } : {}),
    links: readActivityLinks(source) ?? {},
  };
}

/** Indexes canonical message sources and projection dependencies. @internal */
export function ɵindexAgUiCanonicalMessageSources(
  messages: readonly Readonly<Message>[],
  responseSchema?: s.HashbrownType,
): Readonly<Record<string, ɵAgUiCanonicalMessageSource>> {
  const sources: Record<string, ɵAgUiCanonicalMessageSource> = {};
  let pendingReasoning: ReadonlyMap<
    string | undefined,
    readonly Readonly<Extract<Message, { role: 'reasoning' }>>[]
  > = new Map();

  for (const message of messages) {
    if (
      ɵisCancelledTurnMarker(message) ||
      readHistoryDiagnostic(message, responseSchema)
    ) {
      pendingReasoning = new Map();
      continue;
    }
    const association = associateReasoning(pendingReasoning, message);
    pendingReasoning = association.pending;
    const reasoning = association.reasoning;
    if (message.role === 'reasoning') {
      continue;
    }
    if (message.role === 'activity') {
      // An activity never separates reasoning from its assistant message.
      continue;
    }
    if (message.role === 'assistant' || message.role === 'user') {
      Object.defineProperty(sources, message.id, {
        value: {
          message,
          reasoning,
        },
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }

  return sources;
}

interface ɵAgUiMessageProjectionEntry {
  readonly source: Readonly<Message>;
  readonly reasoning: readonly Readonly<
    Extract<Message, { role: 'reasoning' }>
  >[];
  readonly toolResults: readonly (
    Readonly<Extract<Message, { role: 'tool' }>> | undefined
  )[];
  readonly message: Chat.Internal.Message;
  readonly toolCalls: readonly Chat.Internal.ToolCall[];
}

/** An immutable index of canonical message and nested tool-call IDs. @internal */
export interface ɵAgUiCanonicalIdIndex {
  readonly messageIds: readonly string[];
  readonly toolCallIds: readonly string[];
}

/** Builds an immutable canonical ID index for projection-boundary validation. @internal */
export function ɵindexAgUiCanonicalIds(
  messages: readonly Readonly<Message>[],
): ɵAgUiCanonicalIdIndex {
  return Object.freeze({
    messageIds: Object.freeze(messages.map((message) => message.id)),
    toolCallIds: Object.freeze(
      messages.flatMap((message) =>
        message.role === 'assistant'
          ? (message.toolCalls ?? []).map((toolCall) => toolCall.id)
          : [],
      ),
    ),
  });
}

/**
 * Validates an appended canonical fragment against a previously indexed
 * committed history and returns the index for the resulting history.
 *
 * @internal
 */
export function ɵappendAgUiCanonicalIds(
  index: ɵAgUiCanonicalIdIndex,
  appended: readonly Readonly<Message>[],
): ɵAgUiCanonicalIdIndex {
  const messageIds = new Set(index.messageIds);
  const toolCallIds = new Set(index.toolCallIds);
  for (const message of appended) {
    if (
      toolCallIds.has(message.id) &&
      !(message.role === 'tool' && message.toolCallId === message.id)
    ) {
      throw new Error(
        `AG-UI message ID ${message.id} conflicts with a tool call ID`,
      );
    }
    if (messageIds.has(message.id)) {
      throw new Error(`AG-UI message ID ${message.id} is duplicated`);
    }
    messageIds.add(message.id);
    if (message.role !== 'assistant') continue;
    for (const toolCall of message.toolCalls ?? []) {
      if (messageIds.has(toolCall.id)) {
        throw new Error(
          `AG-UI tool call ID ${toolCall.id} conflicts with a message ID`,
        );
      }
      if (toolCallIds.has(toolCall.id)) {
        throw new Error(`AG-UI tool call ID ${toolCall.id} is duplicated`);
      }
      toolCallIds.add(toolCall.id);
    }
  }
  return Object.freeze({
    messageIds: Object.freeze([...messageIds]),
    toolCallIds: Object.freeze([...toolCallIds]),
  });
}

/** Projects canonical history into Hashbrown's existing message model. @internal */
export function projectAgUiMessages(
  messages: readonly Readonly<Message>[],
  toolsByName: Readonly<Record<string, Chat.Internal.Tool>>,
  responseSchema?: s.HashbrownType,
): AgUiMessageProjection {
  const resultsByToolCallId = new Map(
    messages.flatMap((message) =>
      message.role === 'tool' ? [[message.toolCallId, message] as const] : [],
    ),
  );
  const projectedMessages: Chat.Internal.Message[] = [];
  const projectedToolCalls: Chat.Internal.ToolCall[] = [];
  let pendingReasoning: ReadonlyMap<
    string | undefined,
    readonly Readonly<Extract<Message, { role: 'reasoning' }>>[]
  > = new Map();

  for (const message of messages) {
    if (
      ɵisCancelledTurnMarker(message) ||
      readHistoryDiagnostic(message, responseSchema)
    ) {
      pendingReasoning = new Map();
      continue;
    }
    const association = associateReasoning(pendingReasoning, message);
    pendingReasoning = association.pending;
    const reasoning = association.reasoning;
    if (message.role === 'reasoning') {
      continue;
    }

    if (message.role === 'assistant') {
      const toolCalls = message.toolCalls ?? [];
      projectedMessages.push(
        Chat.helpers.ɵwithInternalMessageId(
          {
            role: 'assistant',
            ...copySubagentOwner(message),
            ...(message.content !== undefined
              ? { content: message.content }
              : {}),
            ...(responseSchema && message.content !== undefined
              ? {
                  contentResolved: resolveWithSchema(
                    responseSchema,
                    message.content,
                  ),
                }
              : {}),
            toolCallIds: toolCalls.map((toolCall) => toolCall.id),
            ...(message.encryptedValue !== undefined
              ? { encryptedValue: message.encryptedValue }
              : {}),
            ...(message.metadata !== undefined
              ? { metadata: structuredClone(message.metadata) }
              : {}),
            ...(reasoning.length > 0
              ? {
                  reasoning: {
                    kind: 'details' as const,
                    details: reasoning.map(cloneReasoningMessage),
                  },
                }
              : {}),
          },
          message.id,
        ),
      );
      projectedToolCalls.push(
        ...toolCalls.map((toolCall) =>
          projectToolCall(
            toolCall,
            resultsByToolCallId.get(toolCall.id),
            toolsByName,
            message.subagentRunId,
          ),
        ),
      );
      continue;
    }

    if (message.role === 'activity') {
      // An activity never separates reasoning from its assistant message.
      projectedMessages.push(projectActivity(message));
      continue;
    }

    if (message.role === 'user') {
      projectedMessages.push(
        Chat.helpers.ɵwithInternalMessageId(
          {
            role: 'user',
            ...copySubagentOwner(message),
            content: structuredClone(
              message.content,
            ) as Chat.Internal.UserMessage['content'],
          },
          message.id,
        ),
      );
    }
  }

  return {
    messages: projectedMessages,
    toolCalls: projectedToolCalls,
  };
}

/**
 * Projects canonical history while reusing unchanged projected assistant and
 * user entries from the previous immutable projection cache.
 *
 * @internal
 */
export function ɵreconcileAgUiMessageProjection(
  previous: ɵAgUiMessageProjectionCache | undefined,
  messages: readonly Readonly<Message>[],
  toolsByName: Readonly<Record<string, Chat.Internal.Tool>>,
  responseSchema?: s.HashbrownType,
): ɵAgUiMessageProjectionCache {
  const resultSources = new Map(
    messages.flatMap((message) =>
      message.role === 'tool' ? [[message.toolCallId, message] as const] : [],
    ),
  );
  const previousEntries = previous?.entries ?? [];
  const previousEntriesBySourceId = new Map(
    previousEntries.map((entry) => [entry.source.id, entry]),
  );
  const entries: ɵAgUiMessageProjectionEntry[] = [];
  const projectedMessages: Chat.Internal.Message[] = [];
  const projectedToolCalls: Chat.Internal.ToolCall[] = [];
  const messageSources: Record<string, ɵAgUiCanonicalMessageSource> = {};
  const toolCallSources: Record<string, ɵAgUiCanonicalToolCallSource> = {};
  let pendingReasoning: ReadonlyMap<
    string | undefined,
    readonly Readonly<Extract<Message, { role: 'reasoning' }>>[]
  > = new Map();

  for (const source of messages) {
    if (
      ɵisCancelledTurnMarker(source) ||
      readHistoryDiagnostic(source, responseSchema)
    ) {
      pendingReasoning = new Map();
      continue;
    }
    const association = associateReasoning(pendingReasoning, source);
    pendingReasoning = association.pending;
    const reasoning = association.reasoning;
    if (source.role === 'reasoning') {
      continue;
    }
    if (
      source.role !== 'assistant' &&
      source.role !== 'user' &&
      source.role !== 'activity'
    ) {
      continue;
    }
    if (source.role === 'activity') {
      // An activity never separates reasoning from its assistant message.
      const previousEntry = previousEntriesBySourceId.get(source.id);
      const entry =
        previousEntry !== undefined && previousEntry.source === source
          ? previousEntry
          : createProjectionEntry(source, [], [], toolsByName, responseSchema);
      entries.push(entry);
      projectedMessages.push(entry.message);
      continue;
    }

    const toolResults =
      source.role === 'assistant'
        ? (source.toolCalls ?? []).map((toolCall) =>
            resultSources.get(toolCall.id),
          )
        : [];
    const previousEntry = previousEntriesBySourceId.get(source.id);
    const reusable =
      previous?.toolsByName === toolsByName &&
      previous.responseSchema === responseSchema &&
      previousEntry !== undefined &&
      previousEntry.source === source &&
      sameReferences(previousEntry.reasoning, reasoning) &&
      sameReferences(previousEntry.toolResults, toolResults);
    const entry =
      reusable && previousEntry
        ? previousEntry
        : createProjectionEntry(
            source,
            reasoning,
            toolResults,
            toolsByName,
            responseSchema,
          );
    entries.push(entry);
    projectedMessages.push(entry.message);
    projectedToolCalls.push(...entry.toolCalls);
    Object.defineProperty(messageSources, source.id, {
      value: {
        message: source,
        reasoning,
      },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    if (source.role === 'assistant') {
      for (const [index, toolCall] of (source.toolCalls ?? []).entries()) {
        Object.defineProperty(toolCallSources, toolCall.id, {
          value: { toolCall, result: toolResults[index] },
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
  }

  const projection: AgUiMessageProjection = {
    messages:
      previous &&
      sameReferences(previous.projection.messages, projectedMessages)
        ? previous.projection.messages
        : projectedMessages,
    toolCalls:
      previous &&
      sameReferences(previous.projection.toolCalls, projectedToolCalls)
        ? previous.projection.toolCalls
        : projectedToolCalls,
  };
  return {
    canonicalMessages: messages,
    canonicalIds:
      previous?.canonicalMessages === messages
        ? previous.canonicalIds
        : ɵindexAgUiCanonicalIds(messages),
    toolsByName,
    responseSchema,
    projection,
    entries,
    messageSources,
    toolCallSources,
  };
}

function createProjectionEntry(
  source: Readonly<
    Extract<Message, { role: 'assistant' | 'user' | 'activity' }>
  >,
  reasoning: readonly Readonly<Extract<Message, { role: 'reasoning' }>>[],
  toolResults: readonly (
    Readonly<Extract<Message, { role: 'tool' }>> | undefined
  )[],
  toolsByName: Readonly<Record<string, Chat.Internal.Tool>>,
  responseSchema: s.HashbrownType | undefined,
): ɵAgUiMessageProjectionEntry {
  if (source.role === 'activity') {
    return {
      source,
      reasoning,
      toolResults,
      message: projectActivity(source),
      toolCalls: [],
    };
  }
  if (source.role === 'user') {
    return {
      source,
      reasoning,
      toolResults,
      message: Chat.helpers.ɵwithInternalMessageId(
        {
          role: 'user',
          ...copySubagentOwner(source),
          content: structuredClone(
            source.content,
          ) as Chat.Internal.UserMessage['content'],
        },
        source.id,
      ),
      toolCalls: [],
    };
  }
  const sourceToolCalls = source.toolCalls ?? [];
  return {
    source,
    reasoning,
    toolResults,
    message: Chat.helpers.ɵwithInternalMessageId(
      {
        role: 'assistant',
        ...copySubagentOwner(source),
        ...(source.content !== undefined ? { content: source.content } : {}),
        ...(responseSchema && source.content !== undefined
          ? {
              contentResolved: resolveWithSchema(
                responseSchema,
                source.content,
              ),
            }
          : {}),
        toolCallIds: sourceToolCalls.map((toolCall) => toolCall.id),
        ...(source.encryptedValue !== undefined
          ? { encryptedValue: source.encryptedValue }
          : {}),
        ...(source.metadata !== undefined
          ? { metadata: structuredClone(source.metadata) }
          : {}),
        ...(reasoning.length > 0
          ? {
              reasoning: {
                kind: 'details' as const,
                details: reasoning.map(cloneReasoningMessage),
              },
            }
          : {}),
      },
      source.id,
    ),
    toolCalls: sourceToolCalls.map((toolCall, index) =>
      projectToolCall(
        toolCall,
        toolResults[index],
        toolsByName,
        source.subagentRunId,
      ),
    ),
  };
}

function sameReferences<T>(
  previous: readonly T[],
  next: readonly T[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every((value, index) => value === next[index])
  );
}

function cloneReasoningMessage(
  message: Extract<Message, { role: 'reasoning' }>,
): Extract<Message, { role: 'reasoning' }> {
  return {
    ...message,
    ...(message.metadata !== undefined
      ? { metadata: structuredClone(message.metadata) }
      : {}),
  };
}

function projectToolCall(
  toolCall: NonNullable<
    Extract<Message, { role: 'assistant' }>['toolCalls']
  >[number],
  result: Extract<Message, { role: 'tool' }> | undefined,
  toolsByName: Readonly<Record<string, Chat.Internal.Tool>>,
  subagentRunId: string | undefined,
): Chat.Internal.ToolCall {
  const tool =
    !isProviderToolCall(toolCall) &&
    Object.hasOwn(toolsByName, toolCall.function.name)
      ? toolsByName[toolCall.function.name]
      : undefined;
  const merged = mergeMetadata(
    toolCall.metadata,
    result?.metadata,
    toolCall.id,
  );
  const metadata = result
    ? completeRunningStep(merged, readResultError(result), toolCall.id)
    : merged;
  const encryptedValue = toolCall.encryptedValue ?? result?.encryptedValue;
  const argumentsResolved =
    tool && s.isHashbrownType(tool.schema)
      ? resolveWithSchema(tool.schema, toolCall.function.arguments)
      : isProviderToolCall(toolCall)
        ? parseJsonOrUndefined(toolCall.function.arguments)
        : undefined;

  return {
    id: toolCall.id,
    ...copySubagentOwner({ subagentRunId }),
    ...(typeof result?.subagentRunId === 'string'
      ? { resultSubagentRunId: result.subagentRunId }
      : {}),
    name: toolCall.function.name,
    arguments: toolCall.function.arguments,
    ...(argumentsResolved !== undefined ? { argumentsResolved } : {}),
    ...(encryptedValue !== undefined ? { encryptedValue } : {}),
    ...(metadata !== undefined ? { metadata } : {}),
    status: result ? 'done' : 'pending',
    ...(result
      ? {
          result:
            readResultError(result) === undefined
              ? { status: 'fulfilled' as const, value: result.content }
              : {
                  status: 'rejected' as const,
                  reason: readResultError(result),
                },
        }
      : {}),
  };
}

function mergeMetadata(
  first: Record<string, unknown> | undefined,
  second: Record<string, unknown> | undefined,
  toolCallId: string,
): Record<string, unknown> | undefined {
  if (first === undefined && second === undefined) {
    return undefined;
  }

  return structuredClone({
    ...mergeToolMetadata(first, second ?? {}, 'message', toolCallId),
  });
}

/**
 * Preserves nonempty canonical content-part arrays while retaining JSON text
 * semantics for ordinary application inputs. Empty and invalid part-shaped
 * arrays remain legacy JSON inputs. The enclosing message ownership boundary
 * clones and freezes the validated parts before they leave the lowerer.
 */
function lowerUserContent(value: unknown): UserMessage['content'] {
  if (Array.isArray(value) && value.length > 0) {
    const parsed = UserMessageSchema.shape.content.safeParse(value);
    if (parsed.success) return parsed.data;
  }

  return serializeContent(value);
}

function serializeContent(value: unknown): string {
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? 'null');
}

function serializeResult(value: unknown): string {
  if (value instanceof Error) {
    return value.message;
  }

  return serializeContent(value);
}

function readResultError(
  result: Extract<Message, { role: 'tool' }>,
): string | undefined {
  return typeof result.error === 'string' && result.error.length > 0
    ? result.error
    : readToolOutcome(result.metadata)?.error?.message;
}

/** The text parsed as plain JSON, or undefined when it is not valid JSON. */
function parseJsonOrUndefined(text: string): JsonValue | undefined {
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return undefined;
  }
}

/** Copies an optional canonical owner without conflating the empty owner with the parent. */
function copySubagentOwner(value: { readonly subagentRunId?: string }): {
  readonly subagentRunId?: string;
} {
  return typeof value.subagentRunId === 'string'
    ? { subagentRunId: value.subagentRunId }
    : {};
}

/** Associates reasoning within one owner lane without changing prior pending state. */
function associateReasoning(
  pending: ReadonlyMap<
    string | undefined,
    readonly Readonly<Extract<Message, { role: 'reasoning' }>>[]
  >,
  message: Readonly<Message>,
): {
  readonly pending: ReadonlyMap<
    string | undefined,
    readonly Readonly<Extract<Message, { role: 'reasoning' }>>[]
  >;
  readonly reasoning: readonly Readonly<
    Extract<Message, { role: 'reasoning' }>
  >[];
} {
  const owner = 'subagentRunId' in message ? message.subagentRunId : undefined;
  if (message.role === 'activity') return { pending, reasoning: [] };
  if (message.role === 'reasoning') {
    const next = new Map(pending);
    next.set(owner, Object.freeze([...(pending.get(owner) ?? []), message]));
    return { pending: next, reasoning: [] };
  }
  const reasoning =
    message.role === 'assistant' ? (pending.get(owner) ?? []) : [];
  if (
    (message.role === 'user' || message.role === 'system') &&
    owner === undefined
  ) {
    return { pending: new Map(), reasoning };
  }
  if (!pending.has(owner))
    return { pending, reasoning: Object.freeze(reasoning) };
  const next = new Map(pending);
  next.delete(owner);
  return { pending: next, reasoning: Object.freeze(reasoning) };
}
