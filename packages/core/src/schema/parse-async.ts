import {
  discriminator,
  type HashbrownType,
  internal,
  isAnyOfType,
  isArrayType,
  isHashbrownType,
  isNodeType,
  isObjectType,
} from './base';
import {
  customization,
  type StandardSchemaV1,
  type ValidationContext,
  type ValidationIssue,
} from './custom';
import { getSchemaId } from './from-json-ast';
import {
  type InferSchemaOutput,
  normalizeSchemaInput,
  normalizeSchemaOutput,
  type SchemaOutput,
} from './standard-json-schema';

/** The successful application value or validation issues for the submitted document.
 * @public
 */
export type ParseResult<T> =
  | { readonly success: true; readonly value: T }
  | { readonly success: false; readonly issues: readonly ValidationIssue[] };

type Path = ValidationIssue['path'];
/** Identify a union occurrence even when siblings share the same schema. */
export function occurrence(schema: HashbrownType, path: Path) {
  return JSON.stringify([getSchemaId(schema), ...path]);
}

type Plan = {
  readonly run: (
    signal: AbortSignal,
    winners?: Map<string, number>,
  ) => Promise<ParseResult<unknown>>;
  readonly automatic: boolean;
};
type Prepared = ParseResult<Plan>;
const valid = <T>(value: T) => ({ success: true as const, value });
const invalid = (issues: readonly ValidationIssue[]) => ({
  success: false as const,
  issues,
});
const issue = (path: Path, message: string) => invalid([{ path, message }]);

/** Resolve the wire representation without asking a validator to describe a transformed result. */
export function resolveShape(schema: SchemaOutput) {
  if (isHashbrownType(schema)) return { shape: schema };
  const standard = schema['~standard'];
  if (!standard || !('validate' in standard))
    return { shape: normalizeSchemaOutput(schema) };
  if (standard.version !== 1 || typeof standard.validate !== 'function')
    throw new TypeError('Expected a Standard Schema V1 validator.');
  const shape = normalizeSchemaInput(schema);
  if (!isHashbrownType(shape))
    throw new TypeError('Provide a Skillet shape and an explicit validator.');
  return { shape, validator: schema as typeof schema & StandardSchemaV1 };
}

async function validateStandard(
  validator: StandardSchemaV1,
  value: unknown,
  path: Path,
) {
  const result = await validator['~standard'].validate(value);
  if (result.issues)
    return invalid(
      result.issues.map((i) => ({
        message: i.message,
        path: [
          ...path,
          ...(i.path ?? []).map((segment) => {
            const key = typeof segment === 'object' ? segment.key : segment;
            return typeof key === 'symbol' ? String(key) : key;
          }),
        ],
      })),
    );
  if (result.value === undefined)
    throw new TypeError('A validator must return a defined value.');
  return valid(result.value);
}

function branchIssues(issues: readonly ValidationIssue[], index: number) {
  return issues.map((item) => ({
    ...item,
    branches: [index, ...(item.branches ?? [])],
  }));
}

function prepareUnion(
  schema: HashbrownType,
  options: readonly HashbrownType[],
  json: unknown,
  path: Path,
): Prepared {
  const selector = discriminator(options);
  let indices: readonly number[];
  if (selector) {
    const tag =
      json && typeof json === 'object' && Object.hasOwn(json, selector.key)
        ? (json as Record<string, unknown>)[selector.key]
        : undefined;
    const index = typeof tag === 'string' ? selector.index.get(tag) : undefined;
    if (index === undefined)
      return issue([...path, selector.key], 'Expected a known discriminator.');
    indices = [index];
  } else {
    indices = options.map((_, i) => i);
  }

  const matches: { index: number; plan: Plan }[] = [];
  const failures: ValidationIssue[] = [];
  for (const index of indices) {
    const plan = prepare(options[index], json, path);
    if (plan.success) matches.push({ index, plan: plan.value });
    else failures.push(...branchIssues(plan.issues, index));
  }
  if (!matches.length) return invalid(failures);
  return valid({
    automatic: matches.every(({ plan }) => plan.automatic),
    async run(signal, winners) {
      const issues: ValidationIssue[] = [];
      for (const { index, plan } of matches) {
        signal.throwIfAborted();
        const result = await plan.run(signal, winners);
        signal.throwIfAborted();
        if (result.success) {
          if (winners && !selector)
            winners.set(occurrence(schema, path), index);
          return result;
        }
        issues.push(...branchIssues(result.issues, index));
      }
      return invalid(issues);
    },
  });
}

/** Prepare the complete tree before any application callback runs. */
function prepare(schema: HashbrownType, json: unknown, path: Path): Prepared {
  const options = customization(schema);
  if (options) {
    const inner = prepare(options.schema, json, path);
    if (!inner.success) return inner;
    return valid({
      automatic: inner.value.automatic && options.restore === 'automatic',
      async run(signal, winners) {
        const result = await inner.value.run(signal, winners);
        signal.throwIfAborted();
        if (!result.success) return result;
        if (options.validator)
          return validateStandard(options.validator, result.value, path);
        const issues: ValidationIssue[] = [];
        const ctx: ValidationContext = {
          signal,
          addIssue: (i) =>
            issues.push({
              message: i.message,
              path: [...path, ...(i.path ?? [])],
            }),
        };
        if (options.validate) await options.validate(result.value, ctx);
        signal.throwIfAborted();
        if (issues.length) return invalid(issues);
        const value = options.transform
          ? await options.transform(result.value, ctx)
          : result.value;
        signal.throwIfAborted();
        if (issues.length) return invalid(issues);
        if (value === undefined)
          throw new TypeError('A transform must return a defined value.');
        return valid(value);
      },
    });
  }
  if (isAnyOfType(schema))
    return prepareUnion(
      schema,
      schema[internal].definition.options,
      json,
      path,
    );
  if (isObjectType(schema)) {
    if (
      !json ||
      typeof json !== 'object' ||
      (Object.getPrototypeOf(json) !== Object.prototype &&
        Object.getPrototypeOf(json) !== null)
    )
      return issue(path, 'Expected an object.');
    const shape: Record<string, HashbrownType> =
      schema[internal].definition.shape;
    for (const key of Object.keys(json)) {
      if (
        !Object.hasOwn(shape, key) ||
        ['__proto__', 'constructor', 'prototype'].includes(key)
      )
        return issue([...path, key], 'Unexpected property.');
    }
    return prepareChildren(
      Object.entries(shape).map(([key, child]) => [
        key,
        Object.hasOwn(json, key)
          ? prepare(child, (json as Record<string, unknown>)[key], [
              ...path,
              key,
            ])
          : issue([...path, key], 'Required property is missing.'),
      ]),
      false,
    );
  }
  if (isArrayType(schema)) {
    const { minItems, maxItems, element } = schema[internal].definition;
    if (!Array.isArray(json)) return issue(path, 'Expected an array.');
    if (minItems !== undefined && json.length < minItems)
      return issue(path, 'Too few array items.');
    if (maxItems !== undefined && json.length > maxItems)
      return issue(path, 'Too many array items.');
    return prepareChildren(
      Array.from(json, (item, index) => [
        index,
        prepare(element, item, [...path, index]),
      ]),
      true,
    );
  }
  if (isNodeType(schema)) {
    // Node completion metadata is local. The model writes the inner value.
    const child = prepare(schema[internal].definition.inner, json, path);
    if (!child.success) return child;
    return valid({
      automatic: child.value.automatic,
      async run(signal, winners) {
        const outcome = await child.value.run(signal, winners);
        return outcome.success
          ? valid({
              complete: true,
              partialValue: structuredClone(json),
              value: outcome.value,
            })
          : outcome;
      },
    });
  }
  if (typeof json === 'number' && !Number.isFinite(json))
    return issue(path, 'Expected a finite JSON number.');
  try {
    schema.validate(json, path.map(String));
  } catch (error) {
    return issue(
      path,
      error instanceof Error ? error.message : 'Invalid JSON value.',
    );
  }
  return valid({ automatic: true, run: async () => valid(json) });
}

function prepareChildren(
  children: readonly [string | number, Prepared][],
  array: boolean,
): Prepared {
  const issues = children.flatMap(([, plan]) =>
    plan.success ? [] : plan.issues,
  );
  if (issues.length) return invalid(issues);
  return valid({
    automatic: children.every(
      ([, plan]) => plan.success && plan.value.automatic,
    ),
    async run(signal, winners) {
      const entries: [string | number, unknown][] = [];
      const problems: ValidationIssue[] = [];
      for (const [key, plan] of children) {
        if (!plan.success) continue;
        signal.throwIfAborted();
        const child = await plan.value.run(signal, winners);
        if (child.success) entries.push([key, child.value]);
        else problems.push(...child.issues);
      }
      if (problems.length) return invalid(problems);
      return valid(
        array ? entries.map(([, value]) => value) : Object.fromEntries(entries),
      );
    },
  });
}

/** Check the entire document before exposing JSON or invoking application callbacks. */
export function prepareAnswer(
  { shape, validator }: ReturnType<typeof resolveShape>,
  json: unknown,
): Prepared {
  const plan = prepare(shape, json, []);
  if (!plan.success || !validator) return plan;
  return valid({
    automatic: false,
    async run(signal, winners) {
      const outcome = await plan.value.run(signal, winners);
      signal.throwIfAborted();
      return outcome.success
        ? validateStandard(validator, outcome.value, [])
        : outcome;
    },
  });
}

/** Validate and transform one complete JSON value. Issues are returned as data.
 * Aborts and unexpected application errors reject the promise.
 * @public
 */
export async function parseAsync<S extends SchemaOutput>(
  schema: S,
  json: unknown,
  options?: { readonly signal?: AbortSignal },
): Promise<ParseResult<InferSchemaOutput<S>>> {
  const signal = options?.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  const plan = prepareAnswer(resolveShape(schema), json);
  if (!plan.success) return plan;
  const result = await plan.value.run(signal);
  signal.throwIfAborted();
  return result as ParseResult<InferSchemaOutput<S>>;
}

/** Reconstruct a saved value only when every viable callback is safe to replay. */
export async function restoreValue(
  schema: SchemaOutput,
  json: unknown,
  signal = new AbortController().signal,
) {
  signal.throwIfAborted();
  const { shape, validator } = resolveShape(schema);
  if (validator) return undefined;
  const prepared = prepare(shape, json, []);
  if (!prepared.success) return prepared;
  if (!prepared.value.automatic) return undefined;
  const outcome = await prepared.value.run(signal);
  signal.throwIfAborted();
  return outcome;
}
