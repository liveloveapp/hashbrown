import type { StreamState } from '@cacheplane/json-stream';
import {
  conflictsWithLiteral,
  type HashbrownType,
  type InferPreview,
  initialStreamingValue,
  internal,
  isAnyOfType,
  isArrayType,
  isForbiddenObjectKey,
  isNodeType,
  isObjectType,
  isStreaming,
  streamingBranch,
} from './base';
import { PRIMITIVE_WRAPPER_FIELD_NAME } from './constants';
import { customization } from './custom';
import {
  emptyCache,
  getSchemaId,
  resolveSchemaAtNode,
  unwrapPrimitiveWrapper,
} from './from-json-ast';
import { occurrence } from './parse-async';

type Snapshot = {
  readonly input: unknown;
  readonly value: unknown;
  readonly complete: boolean;
  readonly state?: unknown;
  readonly branch?: number;
};

function synchronous(value: unknown) {
  if (
    value &&
    (typeof value === 'object' || typeof value === 'function') &&
    'then' in value &&
    typeof value.then === 'function'
  ) {
    // A rejected async callback cannot be delivered through the synchronous projection.
    void Promise.resolve(value).catch(() => undefined);
    throw new TypeError('Preview callbacks must be synchronous.');
  }
  return value;
}

function sameFields(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        Object.is(Reflect.get(a, key), Reflect.get(b, key)),
    )
  );
}

/** Resolve the wire root before applying local node metadata. */
export function wireRootType(shape: HashbrownType): string {
  return isNodeType(shape)
    ? wireRootType(shape[internal].definition.inner)
    : shape[internal].definition.type;
}

/**
 * Project one parser stream. Keep application state separate from the JSON parser
 * and use one instance per attempt. Drop the instance when the attempt ends.
 */
export function createPreview<S extends HashbrownType>(
  schema: S,
  onBranchChange?: () => void,
) {
  let previous = new Map<string, Snapshot>();
  return (
    tree: StreamState,
    winners?: ReadonlyMap<string, number>,
  ): InferPreview<S> | undefined => {
    if (tree.error) return undefined;
    const current = new Map<string, Snapshot>();
    const root = unwrapPrimitiveWrapper(
      tree.nodes,
      tree.rootId,
      wireRootType(schema),
      PRIMITIVE_WRAPPER_FIELD_NAME,
    );
    function project(
      shape: HashbrownType,
      id: number,
      scope: string,
      path: readonly (string | number)[],
    ): unknown {
      const node = tree.nodes[id];
      if (!node) return undefined;
      const key = scope + ':' + id + ':' + getSchemaId(shape);
      const complete = node.status === 'complete';
      const before = previous.get(key);
      const config = customization(shape);
      if (config?.stream) {
        if (node.kind !== 'string') return undefined;
        const processor = config.stream;
        const text = complete ? node.value : node.buffer;
        if (typeof text !== 'string') return undefined;
        const input = text.replace(/[\uD800-\uDBFF]$/u, '');
        if (before?.input === input && before.complete === complete) {
          current.set(key, before);
          return before.value;
        }
        const append =
          before &&
          !before.complete &&
          typeof before.input === 'string' &&
          input.startsWith(before.input);
        const delta = append ? input.slice(String(before.input).length) : input;
        const initial = append
          ? before.state
          : synchronous(processor.initial());
        const updated = delta
          ? synchronous(processor.update(initial, { delta }))
          : initial;
        const state =
          complete && processor.finish
            ? synchronous(processor.finish(updated))
            : updated;
        const value = synchronous(processor.preview(state));
        current.set(key, {
          input,
          value,
          complete,
          state: complete ? undefined : state,
        });
        return value;
      }
      let input: unknown;
      let branch: number | undefined;
      if (isNodeType(shape)) {
        const value = project(
          shape[internal].definition.inner,
          id,
          scope,
          path,
        );
        input = { complete, partialValue: node.value, value };
      } else if (isObjectType(shape)) {
        if (node.kind !== 'object') return undefined;
        const fields: Record<string, HashbrownType> =
          shape[internal].definition.shape;
        if (
          node.keys.some(
            (key) => isForbiddenObjectKey(key) || !Object.hasOwn(fields, key),
          )
        )
          return undefined;
        const entries: [string, unknown][] = [];
        const ids = new Map(
          node.keys.map((name, i) => [name, node.children[i]]),
        );
        for (const [name, child] of Object.entries(fields)) {
          const childId = ids.get(name);
          const value =
            childId === undefined
              ? isStreaming(shape) || customization(child)
                ? undefined
                : initialStreamingValue(child)
              : project(
                  child,
                  childId,
                  scope,
                  winners ? [...path, name] : path,
                );
          if (value !== undefined) entries.push([name, value]);
          else if (!isStreaming(shape)) return undefined;
        }
        input = Object.fromEntries(entries);
      } else if (isArrayType(shape)) {
        if (node.kind !== 'array' || (!complete && !isStreaming(shape)))
          return undefined;
        const values: unknown[] = [];
        for (const [index, child] of node.children.entries()) {
          const value = project(
            shape[internal].definition.element,
            child,
            scope,
            winners ? [...path, index] : path,
          );
          if (value !== undefined) values.push(value);
          else if (!isStreaming(shape)) return undefined;
        }
        input = values;
      } else if (isAnyOfType(shape)) {
        const options = shape[internal].definition.options;
        const selected =
          winners?.get(occurrence(config?.schema ?? shape, path)) ??
          streamingBranch(options, tree.nodes, id);
        if (selected === null) return undefined;
        if (selected !== undefined) {
          branch = selected;
          input = project(options[selected], id, key + '/' + selected, path);
        } else {
          for (const [i, option] of options.entries()) {
            if (conflictsWithLiteral(option, tree.nodes, id)) continue;
            input = project(option, id, key + '/' + i, path);
            if (input !== undefined) {
              branch = i;
              break;
            }
          }
        }
        if (
          before?.branch !== undefined &&
          branch !== undefined &&
          before.branch !== branch
        )
          onBranchChange?.();
      } else {
        const { result } = resolveSchemaAtNode(
          shape,
          { ...tree, schema: shape, schemaId: getSchemaId(shape) },
          emptyCache,
          id,
        );
        if (result.state !== 'match') return undefined;
        input = result.value;
      }
      if (input === undefined) return undefined;
      if (
        before &&
        before.branch === branch &&
        sameFields(before.input, input) &&
        before.complete === complete
      ) {
        current.set(key, before);
        return before.value;
      }
      const value = config?.preview
        ? synchronous(config.preview(input))
        : input;
      current.set(key, { input, value, complete, branch });
      return value;
    }
    const value = root === null ? undefined : project(schema, root, '', []);
    previous = current;
    return value as InferPreview<S> | undefined;
  };
}
