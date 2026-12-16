import { EventType } from '@ag-ui/core';
import { create, push, type StreamState } from '@cacheplane/json-stream';
import { apiActions, devActions, internalActions } from './actions';
import type { ChatRuntime } from './chat-runtime';
import type {
  AnyTool,
  MessageInput,
  StructuredAnswer,
  StructuredAssistantMessage,
  StructuredMessage,
} from './models/public_api';
import {
  selectMessages,
  selectPendingInterrupts,
  selectViewMessages,
  type State,
} from './reducers';
import { s } from './schema';
import { createAnswer } from './schema/answer';
import { customization } from './schema/custom';
import { internal } from './schema/constants';
import { resolveShape } from './schema/parse-async';
import type { Store } from './utils/micro-ngrx';
import { deepEqual } from './utils/deep-equal';

const stores = new WeakMap<object, Store<State>>();

/** Associate an opaque runtime identity with its parser and lifecycle events. */
export function registerStructuredStore(key: object, store: Store<State>) {
  stores.set(key, store);
}

/** Compose an optional explicit validator before capturing a request. @internal */
export function ɵstructuredSchema(
  schema: s.SchemaOutput,
  validator?: s.StandardSchemaV1,
): s.SchemaOutput {
  if (!validator) return schema;
  if (!s.isHashbrownType(schema))
    throw new TypeError('An explicit validator requires a Skillet schema.');
  return s.custom({ schema, validator });
}

/** Extract only the wire shape. Preserve streaming markers, constraints and shared nodes. @internal */
export function ɵstructuredShape(schema: s.SchemaOutput): s.HashbrownType {
  const seen = new Map<s.HashbrownType, s.HashbrownType>();
  function visit(node: s.HashbrownType): s.HashbrownType {
    const cached = seen.get(node);
    if (cached) return cached;
    const config = customization(node);
    if (config) return visit(config.schema);
    seen.set(node, node);
    let shape = node;
    if (s.isObjectType(node)) {
      const def = node[internal].definition;
      const children = Object.entries<s.HashbrownType>(def.shape).map(
        ([k, v]) => [k, visit(v)] as const,
      );
      if (children.some(([k, v]) => v !== def.shape[k]))
        shape = new s.ObjectType({
          ...def,
          shape: Object.fromEntries(children),
        });
    } else if (s.isArrayType(node)) {
      const def = node[internal].definition;
      const element = visit(def.element);
      if (element !== def.element) shape = new s.ArrayType({ ...def, element });
    } else if (s.isAnyOfType(node)) {
      const def = node[internal].definition;
      const options = def.options.map(visit);
      if (options.some((v, i) => v !== def.options[i]))
        shape = s.anyOf(options);
    } else if (s.isNodeType(node)) {
      const inner = visit(node[internal].definition.inner);
      if (inner !== node[internal].definition.inner) shape = s.node(inner);
    }
    seen.set(node, shape);
    return shape;
  }
  return visit(resolveShape(schema).shape);
}

/** Quote structured string inputs for the transport's already-serialized text channel. @internal */
export function ɵstructuredInputs<I, T extends AnyTool>(
  messages: MessageInput<I, T>[],
): MessageInput<I, T>[] {
  return messages.map((m) => {
    if (m.role !== 'assistant') return m;
    if ('validation' in m || 'result' in m || 'preview' in m || 'json' in m)
      throw new TypeError('Supply assistant history as JSON in content.');
    return typeof m.content === 'string'
      ? { ...m, content: JSON.stringify(m.content) as I }
      : m;
  });
}

type Answer = StructuredAnswer<unknown, unknown, unknown>;
type Assistant = StructuredAssistantMessage<unknown, unknown, unknown, AnyTool>;
const idle: Answer = {
  json: undefined,
  preview: undefined,
  result: undefined,
  validation: { status: 'idle' },
};
type Entry = {
  readonly answer: ReturnType<typeof createAnswer>;
  readonly historical: boolean;
  text: string;
  tree?: StreamState;
  pending?: Promise<void>;
  error?: Error;
  eligible?: boolean;
  previous?: Assistant;
};

/** Compare local behavior as well as shape when React rebuilds an inline schema. */
function sameHistorySchema(a: s.SchemaOutput, b: s.SchemaOutput): boolean {
  if (a === b) return true;
  if (!s.isHashbrownType(a) || !s.isHashbrownType(b)) return false;
  const left = customization(a);
  const right = customization(b);
  if (left || right) {
    return (
      !!left &&
      !!right &&
      left.restore === right.restore &&
      left.validate === right.validate &&
      left.transform === right.transform &&
      left.validator === right.validator &&
      left.preview === right.preview &&
      left.stream === right.stream &&
      sameHistorySchema(left.schema, right.schema)
    );
  }
  const x = a[internal].definition;
  const y = b[internal].definition;
  if (
    x.type !== y.type ||
    x.description !== y.description ||
    x.streaming !== y.streaming
  )
    return false;
  if (s.isObjectType(a) && s.isObjectType(b)) {
    const first = a[internal].definition.shape;
    const second = b[internal].definition.shape;
    const keys = Object.keys(second);
    return (
      Object.keys(first).length === keys.length &&
      keys.every(
        (key) =>
          Object.hasOwn(first, key) &&
          sameHistorySchema(first[key], second[key]),
      )
    );
  }
  if (s.isArrayType(a) && s.isArrayType(b)) {
    const first = a[internal].definition;
    const second = b[internal].definition;
    return (
      first.minItems === second.minItems &&
      first.maxItems === second.maxItems &&
      sameHistorySchema(first.element, second.element)
    );
  }
  if (s.isAnyOfType(a) && s.isAnyOfType(b)) {
    const first = a[internal].definition.options;
    const second = b[internal].definition.options;
    return (
      first.length === second.length &&
      first.every((node, i) => sameHistorySchema(node, second[i]))
    );
  }
  if (s.isNodeType(a) && s.isNodeType(b))
    return sameHistorySchema(
      a[internal].definition.inner,
      b[internal].definition.inner,
    );
  return deepEqual(x, y);
}

function asError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Project one runtime's canonical transcript outside reducers and framework renders.
 * Capture callbacks at attempt start. Discard replaced entries before publishing async work.
 * @internal
 */
export function ɵstructuredChat<
  S extends s.SchemaOutput,
  T extends AnyTool,
  StateValue,
  Result = s.InferSchemaOutput<S>,
>(
  runtime: ChatRuntime<s.InferSchemaInput<S>, T, StateValue>,
  initial: s.SchemaOutput,
  ui = false,
) {
  type Message = StructuredMessage<
    s.InferSchemaInput<S>,
    s.InferPreview<S>,
    Result,
    T
  >;
  type View = Extract<Message, { role: 'assistant' }>;
  const registered = stores.get(runtime.resume);
  if (!registered) throw new Error('Unknown structured chat runtime.');
  const store = registered;
  let latest = initial;
  let captured = initial;
  let active = false;
  let interrupted = false;
  const entries = new Map<string, Entry>();
  const attempt = new Set<string>();
  // An internal reload retains earlier validated turns. An application replacing
  // history, even with the same IDs, always follows the restoration policy.
  const reloads = new WeakSet<object>();
  const observers = new Set<() => void>();
  let disposed = false;

  function remove(id: string) {
    const entry = entries.get(id);
    entries.delete(id);
    entry?.answer.cancel();
    attempt.delete(id);
  }
  function clear() {
    for (const id of entries.keys()) remove(id);
    active = false;
  }
  function cancel() {
    for (const entry of entries.values()) {
      if (entry.pending) {
        entry.answer.cancel();
        entry.pending = undefined;
      }
    }
    for (const id of attempt) {
      const entry = entries.get(id);
      if (!entry) continue;
      entry.tree = undefined;
      entry.answer.cancel();
    }
    attempt.clear();
    active = false;
  }
  function make(id: string, text: string, historical: boolean) {
    remove(id);
    const entry: Entry = {
      answer: createAnswer(historical ? latest : captured),
      text,
      historical,
    };
    entries.set(id, entry);
    return entry;
  }
  function accept(id: string, entry: Entry, previous?: Entry) {
    if (!entry.tree || entry.error || entry.pending) return;
    const task = previous
      ? entry.answer.revalidate(entry.tree, previous.answer.current.preview)
      : entry.answer.complete(entry.tree, entry.historical);
    entry.eligible = entry.answer.current.json !== undefined;
    entry.tree = undefined;
    const pending = task
      .catch((error) => {
        if (entries.get(id) === entry && entry.pending === pending)
          entry.error = asError(error);
      })
      .finally(() => {
        if (disposed || entries.get(id) !== entry || entry.pending !== pending)
          return;
        entry.pending = undefined;
        publish();
      });
    entry.pending = pending;
    return pending;
  }
  function update(entry: Entry, tree: StreamState) {
    if (entry.error || entry.tree === tree) return;
    entry.tree = tree;
    try {
      entry.answer.update(tree);
    } catch (error) {
      entry.error = asError(error);
    }
  }

  function read(restore = false) {
    const root = store.read((state) => state);
    const views = selectViewMessages(root);
    const source = new Map(
      selectMessages(root).flatMap((m) =>
        m.role === 'assistant' && m.id
          ? [[m.id, m.content ?? ''] as const]
          : [],
      ),
    );
    const seen = new Set<string>();
    let current: Assistant | undefined;
    let last: Assistant | undefined;
    let error: Error | undefined;
    let validating = false;
    const messages = views.map((m) => {
      if (m.role !== 'assistant') {
        if (m.role === 'user' && !m.subagentRunId) {
          current = undefined;
          error = undefined;
        }
        return m;
      }
      const { content, ...metadata } = m;
      const id = m.id;
      seen.add(id);
      const parser = root.streamingMessage.accumulators?.get(id);
      const text = parser?.message?.content ?? source.get(id) ?? '';
      const toolOnly =
        m.toolCalls.length > 0 || (!text && !!m.serverToolCalls?.length);
      let entry = entries.get(id);
      if (entry && ((entry.text !== text && !attempt.has(id)) || toolOnly)) {
        remove(id);
        entry = undefined;
      }
      const parent = !m.subagentRunId;
      if (!ui && !toolOnly && parent && active && (parser || !entry)) {
        if (!entry) {
          entry = make(id, text, false);
          attempt.add(id);
        }
        if (attempt.has(id)) {
          const changed = entry.text !== text;
          entry.text = text;
          const tree = parser?.outputParserState;
          if (tree) update(entry, tree);
          else if (text && (changed || !entry.tree))
            update(entry, push(create(), text));
        }
      }
      if (!entry && !ui && restore && !toolOnly && text && parent) {
        entry = make(id, text, true);
        // Historical answers have no streaming phase. Check the whole document
        // before invoking even a nested preview on retained diagnostic text.
        entry.tree = push(create(), text);
        void accept(id, entry);
      }
      const answer = ui
        ? { ...idle, preview: content }
        : (entry?.answer.current ?? idle);
      const next = { ...metadata, ...answer };
      const previous = entry?.previous;
      const message =
        previous &&
        previous.validation === answer.validation &&
        previous.preview === answer.preview &&
        deepEqual(previous, next)
          ? previous
          : next;
      if (entry) entry.previous = message;
      if (parent && !toolOnly) error = entry?.error;
      if (answer.validation.status === 'validating') validating = true;
      last = message;
      if (parent && !toolOnly) current = message;
      return message;
    });
    for (const id of entries.keys()) if (!seen.has(id)) remove(id);
    return {
      messages: messages as Message[],
      current: current as View | undefined,
      last: last as View | undefined,
      error,
      validating,
    };
  }
  let snapshot = read();
  function publish(restore = false) {
    if (disposed) return;
    snapshot = read(restore);
    for (const notify of observers) notify();
  }
  const signal = Object.assign(() => snapshot, {
    subscribe(fn: (value: typeof snapshot) => void) {
      const notify = () => fn(snapshot);
      observers.add(notify);
      notify();
      return () => {
        observers.delete(notify);
      };
    },
  });
  function start() {
    disposed = false;
    const off = [
      store.when(apiActions.generateMessageStart, () => {
        captured = latest;
        active = true;
        interrupted = false;
      }),
      store.when(apiActions.generateMessageEvent, ({ payload }) => {
        if (payload.type === EventType.RUN_FINISHED)
          interrupted = payload.outcome?.type === 'interrupt';
      }),
      store.when(apiActions.generateMessageSuccess, ({ payload }) => {
        if (!active) return;
        const { current } = read();
        active = false;
        const ok =
          !interrupted &&
          !payload.toolCalls.length &&
          (!payload.finishReason || payload.finishReason === 'stop') &&
          !store.read(selectPendingInterrupts) &&
          !runtime.pendingConversationRecovery();
        for (const id of attempt) {
          const entry = entries.get(id);
          if (!entry) continue;
          if (ok && current?.id === id) void accept(id, entry);
          else entry.answer.cancel();
          entry.tree = undefined;
        }
        attempt.clear();
        publish();
      }),
      store.when(devActions.restoreConversation, () => {
        clear();
        publish(true);
      }),
      store.when(devActions.setMessages, ({ payload }) => {
        if (reloads.delete(payload.messages)) {
          cancel();
          publish();
          return;
        }
        clear();
        publish(true);
      }),
      store.when(
        devActions.sendMessage,
        devActions.resendMessages,
        devActions.stopMessageGeneration,
        apiActions.generateMessageError,
        internalActions.generationAttemptRolledBack,
        internalActions.generationCancelled,
        internalActions.generationSilentlyRetired,
        () => {
          cancel();
          publish();
        },
      ),
      store.when(internalActions.interruptThreadRetired, () => {
        clear();
        publish();
      }),
      store.select(selectViewMessages, () => publish()),
    ];
    publish(true);
    return () => {
      disposed = true;
      off.forEach((fn) => fn());
      clear();
    };
  }
  return {
    signal,
    start,
    configure(schema: s.SchemaOutput) {
      if (latest === schema) return;
      const previous = latest;
      latest = schema;
      // Live turns own their captured callbacks. A historical check is tied to
      // the current schema, including callbacks absent from its JSON Schema.
      let changed = false;
      for (const entry of entries.values()) {
        if (
          !entry.historical ||
          !entry.pending ||
          entry.answer.current.validation.status !== 'validating'
        )
          continue;
        if (!changed && sameHistorySchema(previous, schema)) return;
        entry.answer.cancel();
        entry.pending = undefined;
        changed = true;
      }
      if (changed) publish();
    },
    stop(clearStreamingMessage = false) {
      if (snapshot.validating) {
        cancel();
        publish();
        if (!runtime.isLoading()) return;
      }
      runtime.stop(clearStreamingMessage);
    },
    async validateMessage(id: string) {
      const previous = entries.get(id);
      if (!previous?.eligible)
        throw new Error('Expected a completed structured answer.');
      // A manual restore publishes JSON synchronously. Its bookkeeping promise
      // may still be queued when the host immediately asks for validation.
      if (
        previous.pending &&
        previous.answer.current.validation.status === 'validating'
      ) {
        await previous.pending;
        if (previous.error) throw previous.error;
        return;
      }
      const entry = make(id, previous.text, true);
      entry.tree = push(create(), previous.text);
      const pending = accept(id, entry, previous);
      publish();
      await pending;
      if (entry.error) throw entry.error;
    },
    reload() {
      const messages = runtime.messages();
      const index = messages.findLastIndex((m) => m.role !== 'activity');
      if (messages[index]?.role !== 'assistant') return false;
      const raw = new Map(
        store
          .read(selectMessages)
          .flatMap((m) =>
            m.role === 'assistant' && m.id ? [[m.id, m.content] as const] : [],
          ),
      );
      const history = messages
        .slice(0, index)
        .map((m) =>
          m.role === 'assistant'
            ? { ...m, content: raw.get(m.id) as s.InferSchemaInput<S> }
            : m,
        );
      reloads.add(history);
      runtime.setMessages(history);
      return true;
    },
  };
}
