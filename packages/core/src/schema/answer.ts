import { finish, resolve, type StreamState } from '@cacheplane/json-stream';
import { type InferPreview } from './base';
import { PRIMITIVE_WRAPPER_FIELD_NAME } from './constants';
import type { StructuredAnswer } from '../models/view.models';
import { unwrapPrimitiveWrapper } from './from-json-ast';
import { prepareAnswer, resolveShape } from './parse-async';
import { createPreview, wireRootType } from './preview';
import type {
  InferSchemaInput,
  InferSchemaOutput,
  SchemaOutput,
} from './standard-json-schema';

type Answer<S extends SchemaOutput> = StructuredAnswer<
  InferSchemaInput<S>,
  InferPreview<S>,
  InferSchemaOutput<S>
>;

/**
 * Own one structured answer attempt outside the parser and the message history.
 * Only call complete after a successful final answer. Cancel on replacement,
 * disposal or failure. A closed JSON document alone never triggers validation.
 */
export function createAnswer<S extends SchemaOutput>(schema: S) {
  const resolved = resolveShape(schema);
  const controller = new AbortController();
  const { signal } = controller;
  let changedBranch = false;
  let project: ReturnType<typeof createPreview> | undefined = createPreview(
    resolved.shape,
    () => {
      changedBranch = true;
    },
  );
  let pending: Promise<void> | undefined;
  let current: Answer<S> = {
    json: undefined,
    preview: undefined,
    result: undefined,
    validation: { status: 'idle' },
  };

  function cancel() {
    if (!project) return;
    project = undefined;
    if (current.validation.status === 'validating') {
      current = {
        ...current,
        result: undefined,
        validation: { status: 'idle' },
      };
    }
    controller.abort();
  }

  function update(tree: StreamState) {
    if (!project || pending) return;
    try {
      changedBranch = false;
      const preview = project(tree) as InferPreview<S> | undefined;
      if (
        (preview !== undefined || changedBranch) &&
        !Object.is(preview, current.preview)
      )
        current = { ...current, preview };
    } catch (error) {
      cancel();
      throw error;
    }
  }

  async function finalize(
    tree: StreamState,
    mode: 'live' | 'restore' | 'revalidate',
  ) {
    if (!project) return;
    try {
      const closed = finish(tree);
      if (closed.error || !closed.complete) return;
      const rootId = unwrapPrimitiveWrapper(
        closed.nodes,
        closed.rootId,
        wireRootType(resolved.shape),
        PRIMITIVE_WRAPPER_FIELD_NAME,
      );
      const json = resolve({ ...closed, rootId }) as InferSchemaInput<S>;
      const prepared = prepareAnswer(resolved, json);
      if (!prepared.success) {
        // Only an explicitly rechecked answer has already satisfied a prior
        // wire shape. Never promote malformed live output or diagnostic text.
        if (mode === 'revalidate') {
          current = {
            ...current,
            json,
            result: undefined,
            validation: { status: 'invalid', issues: prepared.issues },
          };
        }
        return;
      }
      const restoring = mode === 'restore';

      changedBranch = false;
      const preview = project(closed) as InferPreview<S> | undefined;
      current = {
        json,
        preview:
          preview === undefined && !changedBranch ? current.preview : preview,
        result: undefined,
        validation: {
          status:
            restoring && !prepared.value.automatic ? 'idle' : 'validating',
        },
      };
      if (restoring && !prepared.value.automatic) return;
      const winners = new Map<string, number>();
      const outcome = await prepared.value.run(signal, winners);
      if (signal.aborted) return;
      if (!outcome.success) {
        current = {
          ...current,
          validation: { status: 'invalid', issues: outcome.issues },
        };
        return;
      }
      const result = outcome.value as InferSchemaOutput<S>;
      const selected = winners.size
        ? (project(closed, winners) as InferPreview<S> | undefined)
        : current.preview;
      current = {
        json,
        preview: selected,
        result,
        validation: { status: 'valid', value: result },
      };
    } catch (error) {
      if (signal.aborted) return;
      current = {
        ...current,
        result: undefined,
        validation: { status: 'idle' },
      };
      throw error;
    } finally {
      project = undefined;
    }
  }
  return {
    get current() {
      return current;
    },
    update,
    complete(tree: StreamState, restoring = false) {
      return (pending ??= finalize(tree, restoring ? 'restore' : 'live'));
    },
    /** Recheck a previously accepted document and retain its last preview on a shape mismatch. */
    revalidate(tree: StreamState, preview: InferPreview<S> | undefined) {
      if (pending) return pending;
      current = { ...current, preview };
      return (pending = finalize(tree, 'revalidate'));
    },
    cancel,
  };
}
