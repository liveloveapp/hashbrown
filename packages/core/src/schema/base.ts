/**
 * Skillet is an LLM-optimized streaming JSON Parser - perfectly suited for streaming hot and fresh JSON.
 *
 * Portions of this code are derived from Zod (MIT License) (https://github.com/colinhacks/zod).
 * See the LICENSE file in the project root for full license text.
 *
 * @license MIT
 * @author LiveLoveApp, LLC
 * @see https://github.com/liveloveapp/hashbrown
 * @see https://github.com/colinhacks/zod
 */

/* eslint-disable @typescript-eslint/no-empty-object-type */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unused-vars */

import type { AstNode, StreamError } from '@cacheplane/json-stream';
import { internal } from './constants';
import type { CustomType } from './custom';
import type { StandardJSONSchemaV1 } from './standard-json-schema';
import {
  emptyCache,
  ensureCache,
  getNode,
  getSchemaId,
  readCacheValue,
  resolveSchemaAtNode,
  reuseCachedArray,
  reuseCachedObject,
  writeCacheValue,
} from './from-json-ast';
import {
  CleanInterfaceShape,
  Flatten,
  IsStringUnion,
  IsUnion,
  UnionToTuple,
} from '../utils/types';

/**
 * @internal
 */
export { internal, PRIMITIVE_WRAPPER_FIELD_NAME } from './constants';

/**
 * JSON value that may be partially resolved while parsing.
 *
 * @public
 */
export type JsonResolvedValue =
  | null
  | boolean
  | number
  | string
  | JsonResolvedValue[]
  | { [key: string]: JsonResolvedValue }
  | undefined;

type TypeInternals = {
  definition: HashbrownTypeDefinition;
};

/**
 * String Format.
 *
 * @public
 */
export type StringFormat =
  | 'date-time'
  | 'time'
  | 'date'
  | 'duration'
  | 'email'
  | 'hostname'
  | 'ipv4'
  | 'ipv6'
  | 'uuid';

/**
 * @internal
 */
export interface HashbrownTypeCtor<
  T extends HashbrownType,
  D = T[internal]['definition'],
> {
  new (def: D): T;
  init(inst: T, def: D): asserts inst is T;
  toJsonSchema(schema: any): any;
  toTypeScript: (pathSeen?: Set<HashbrownType>) => string;
  fromJsonAstImpl: (schema: HashbrownTypeCtor<T, D>) => FromJsonAstImpl<T>;
}

/**
 * @internal
 */
export const HashbrownTypeCtor = <
  T extends HashbrownType,
  D extends TypeInternals['definition'] = T[internal]['definition'],
>({
  name,
  initializer,
  toJsonSchemaImpl,
  toTypeScriptImpl,
  fromJsonAstImpl,
  validateImpl,
}: {
  name: string;
  initializer?: (instance: T, definition: D) => void;
  toJsonSchemaImpl: (schema: T) => any;
  toTypeScriptImpl: (schema: T, pathSeen: Set<HashbrownType>) => string;
  fromJsonAstImpl: (schema: T) => FromJsonAstImpl<T>;
  validateImpl: (
    schema: T,
    definition: D,
    object: unknown,
    path: string[],
  ) => void;
}): HashbrownTypeCtor<T, D> => {
  class Class implements Omit<HashbrownType, internal> {
    private fromJsonAstImpl: (
      input: FromJsonAstInput,
    ) => FromJsonAstOutput<any>;
    constructor(definition: D) {
      Class.init(this as any, definition);
      this.fromJsonAstImpl = fromJsonAstImpl(this as any) as (
        input: FromJsonAstInput,
      ) => FromJsonAstOutput<any>;
    }

    static init(instance: T, definition: D) {
      instance[internal] ??= { definition } as unknown as T[internal];
      initializer?.(instance, definition);
      instance[internal].definition = definition;
    }

    toJsonSchema() {
      return toJsonSchemaImpl(this as any);
    }

    toTypeScript(pathSeen: Set<HashbrownType> = new Set()) {
      return toTypeScriptImpl(this as any, pathSeen);
    }

    fromJsonAst(input: FromJsonAstInput) {
      if (input.error)
        return {
          result: { state: 'invalid' as const },
          cache: ensureCache(input.cache),
        };
      return this.fromJsonAstImpl(input);
    }

    validate(object: unknown, path: string[] = []) {
      return validateImpl(
        this as any,
        (this as any)[internal].definition,
        object,
        path,
      );
    }
  }

  Object.defineProperty(Class, 'name', { value: name });

  return Class as unknown as HashbrownTypeCtor<T, D>;
};

interface HashbrownTypeDefinition {
  type:
    | 'string'
    | 'literal'
    | 'number'
    | 'boolean'
    | 'integer'
    | 'object'
    | 'array'
    | 'enum'
    | 'any-of'
    | 'null'
    | 'node';
  description: string;
  streaming: boolean;
}
/**
 * @public
 */
export interface HashbrownType<out Result = unknown> {
  [internal]: HashbrownTypeInternals<Result>;
  toJsonSchema: () => any;
  validate: (object: unknown, path?: string[]) => void;
  toTypeScript: (pathSeen?: Set<HashbrownType>) => string;
  fromJsonAst: (input: FromJsonAstInput) => FromJsonAstOutput<Result>;
}

/**
 * @internal
 */
export interface HashbrownTypeInternals<
  out Result = unknown,
> extends HashbrownType<Result> {
  definition: HashbrownTypeDefinition;
  result: Result;
}

/**
 * @public
 */
export const HashbrownType: HashbrownTypeCtor<HashbrownType> =
  HashbrownTypeCtor({
    name: 'HashbrownType',
    toJsonSchemaImpl: () => {
      return;
    },
    toTypeScriptImpl: () => {
      return '';
    },
    fromJsonAstImpl: () => {
      return (input: FromJsonAstInput) => ({
        result: { state: 'invalid' },
        cache: input.cache ?? emptyCache,
      });
    },
    validateImpl: () => {
      return;
    },
  });

export type FromJsonAstInput = {
  nodes: AstNode[];
  rootId: number | null;
  error: StreamError | null;
  cache?: FromJsonAstCache;
  schemaId: number;
  schema: HashbrownType;
};

/**
 * Result of matching a parsed JSON value against a schema.
 *
 * @public
 */
export type FromJsonAstResult<T> =
  { state: 'match'; value: T } | { state: 'no-match' } | { state: 'invalid' };

/**
 * Cached schema results reused while JSON output streams.
 *
 * @public
 */
export type FromJsonAstCache = {
  byNodeId: Record<number, JsonResolvedValue>;
  byNodeIdAndSchemaId: Record<string, JsonResolvedValue>;
};

/**
 * Schema match result and updated streaming parse cache.
 *
 * @public
 */
export type FromJsonAstOutput<T> = {
  result: FromJsonAstResult<T>;
  cache: FromJsonAstCache;
};

type FromJsonAstImpl<T extends HashbrownType> = (
  input: FromJsonAstInput,
) => FromJsonAstOutput<T[internal]['result']>;

const FORBIDDEN_OBJECT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

/** The initial value of a child that can preview before its key arrives. */
export function initialStreamingValue(
  childSchema: HashbrownType,
): JsonResolvedValue | undefined {
  if (!isStreaming(childSchema)) {
    return undefined;
  }

  if (isStringType(childSchema)) {
    return '';
  }

  if (isArrayType(childSchema)) {
    return [];
  }

  if (isObjectType(childSchema)) {
    const childShape = childSchema[internal].definition.shape as Record<
      string,
      HashbrownType
    >;
    const hasNonStreamingChild = Object.values(childShape).some(
      (child) => !isStreaming(child),
    );
    if (hasNonStreamingChild) {
      return undefined;
    }

    return {};
  }

  return undefined;
}

/** Keys that cannot safely appear in a structured object. */
export function isForbiddenObjectKey(key: string) {
  return FORBIDDEN_OBJECT_KEYS.has(key);
}

/** Guard recursive TypeScript formatting along the current branch. */
function visitType(schema: HashbrownType, pathSeen: Set<HashbrownType>) {
  if (pathSeen.has(schema)) {
    const desc = schema[internal].definition.description || '<anonymous>';
    throw new Error(`Cycle detected in schema at "${desc}"`);
  }
  pathSeen.add(schema);
}

function formatPath(path: string[]) {
  return path.length === 0 ? '<root>' : path.join('.');
}

const stringPatternCache = new WeakMap<StringTypeDefinition, RegExp>();

function getPatternRegex(definition: StringTypeDefinition) {
  if (!definition.pattern) {
    return undefined;
  }

  const cached = stringPatternCache.get(definition);
  if (cached && cached.source === definition.pattern) {
    return cached;
  }

  let regex: RegExp;
  try {
    regex = new RegExp(definition.pattern);
  } catch (error) {
    throw new Error(
      `Invalid string pattern "${definition.pattern}": ${(error as Error).message}`,
      { cause: error },
    );
  }
  stringPatternCache.set(definition, regex);
  return regex;
}

function validateNumberConstraints(
  definition: NumberConstraints,
  value: number,
  path: string[],
) {
  const formattedPath = formatPath(path);

  if (!Number.isFinite(value)) {
    throw new Error(`Expected a finite number at: ${formattedPath}`);
  }

  if (definition.multipleOf !== undefined) {
    if (definition.multipleOf <= 0 || !Number.isFinite(definition.multipleOf)) {
      throw new Error(`multipleOf must be > 0 at: ${formattedPath}`);
    }

    const ratio = value / definition.multipleOf;
    const rounded = Math.round(ratio);
    const epsilon = Number.EPSILON * Math.max(1, Math.abs(ratio));
    if (Math.abs(ratio - rounded) > epsilon) {
      throw new Error(
        `Expected a multipleOf ${definition.multipleOf} at: ${formattedPath}`,
      );
    }
  }

  if (definition.maximum !== undefined && value > definition.maximum) {
    throw new Error(`Expected <= ${definition.maximum} at: ${formattedPath}`);
  }
  if (
    definition.exclusiveMaximum !== undefined &&
    value >= definition.exclusiveMaximum
  ) {
    throw new Error(
      `Expected < ${definition.exclusiveMaximum} at: ${formattedPath}`,
    );
  }
  if (definition.minimum !== undefined && value < definition.minimum) {
    throw new Error(`Expected >= ${definition.minimum} at: ${formattedPath}`);
  }
  if (
    definition.exclusiveMinimum !== undefined &&
    value <= definition.exclusiveMinimum
  ) {
    throw new Error(
      `Expected > ${definition.exclusiveMinimum} at: ${formattedPath}`,
    );
  }
}

/**
 * --------------------------------------
 * --------------------------------------
 *             String Type
 * --------------------------------------
 * --------------------------------------
 */

interface StringTypeDefinition extends HashbrownTypeDefinition {
  type: 'string';
  pattern?: string;
  format?: StringFormat;
}

/**
 * @internal
 */
export interface StringTypeInternals extends HashbrownTypeInternals<string> {
  definition: StringTypeDefinition;
}

/**
 * @public
 */
export interface StringType extends HashbrownType<string> {
  [internal]: StringTypeInternals;
}

/**
 * Description and constraints accepted by string schemas.
 *
 * @public
 */
export type StringConstraintsInput = {
  pattern?: string | RegExp;
  format?: StringFormat;
};

type StringConstraints = {
  pattern?: string;
  format?: StringFormat;
};

type NumberConstraints = {
  multipleOf?: number;
  maximum?: number;
  exclusiveMaximum?: number;
  minimum?: number;
  exclusiveMinimum?: number;
};

type Scalar =
  | StringType
  | BooleanType
  | NullType
  | NumberType
  | IntegerType
  | LiteralType
  | EnumType;

/** Read one scalar, retaining the incomplete string buffer only for streaming strings. */
function scalarParser<T extends Scalar>(schema: T): FromJsonAstImpl<T> {
  return (input) => {
    const def = schema[internal].definition;
    const cache = ensureCache(input.cache);
    const node = getNode(input.nodes, input.rootId);
    if (
      node?.kind === 'string' &&
      def.type === 'string' &&
      def.streaming &&
      node.status !== 'complete' &&
      node.buffer !== undefined
    )
      return {
        result: { state: 'match', value: node.buffer as T[internal]['result'] },
        cache,
      };
    if (node?.status === 'complete' && node.value !== undefined) {
      const value = node.value;
      const matches =
        def.type === 'literal'
          ? node.kind === typeof def.value && value === def.value
          : def.type === 'integer'
            ? node.kind === 'number' && Number.isInteger(value)
            : def.type === 'enum'
              ? node.kind === 'string' && def.entries.includes(node.value)
              : node.kind === def.type;
      if (matches)
        return {
          result: { state: 'match', value: value as T[internal]['result'] },
          cache,
        };
    }
    return { result: { state: 'no-match' }, cache };
  };
}

/** Emit only defined constraints, excluding the local streaming flag. */
function scalarJsonSchema(schema: Scalar) {
  const def = schema[internal].definition;
  const result: Record<string, unknown> = {
    type: def.type,
    description: def.description,
  };
  const keys =
    def.type === 'string'
      ? ['pattern', 'format']
      : def.type === 'number' || def.type === 'integer'
        ? numberConstraintKeys
        : [];
  for (const key of keys) {
    const value = Reflect.get(def, key);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

/** Constraint names shared by JSON Schema import and export. */
export const numberConstraintKeys = [
  'multipleOf',
  'maximum',
  'exclusiveMaximum',
  'minimum',
  'exclusiveMinimum',
] as const;

/** Print the same scalar name and description used by the wire schema. */
function scalarTypeScript(schema: Scalar) {
  const { description, type } = schema[internal].definition;
  return `/* ${description} */ ${type}`;
}

/**
 * @public
 */
export const StringType: HashbrownTypeCtor<StringType> =
  HashbrownTypeCtor<StringType>({
    name: 'String',
    toJsonSchemaImpl: scalarJsonSchema,
    toTypeScriptImpl: scalarTypeScript,
    fromJsonAstImpl: scalarParser,
    validateImpl: (
      schema: any,
      definition,
      object: unknown,
      path: string[],
    ) => {
      const formattedPath = formatPath(path);
      if (typeof object !== 'string') {
        throw new Error(
          `Expected a string at: ${formattedPath}, got ${typeof object}`,
        );
      }
      if (definition.pattern !== undefined) {
        const regex = getPatternRegex(definition);
        if (!regex) {
          throw new Error(`Invalid string pattern at: ${formattedPath}`);
        }
        if (!regex.test(object)) {
          throw new Error(
            `Expected a string matching pattern at: ${formattedPath}`,
          );
        }
      }
      return;
    },
  });

/**
 * @public
 */
export function isStringType(type: HashbrownType): type is StringType {
  return type[internal].definition.type === 'string';
}

/**
 * @public
 */
export function string(
  description: string,
  constraints?: StringConstraintsInput,
): StringType {
  const normalized: StringConstraints = normalizeStringConstraints(constraints);
  return new StringType({
    type: 'string',
    description,
    streaming: false,
    ...normalized,
  });
}

/**
 * --------------------------------------
 * --------------------------------------
 *          Literal Type
 * --------------------------------------
 * --------------------------------------
 */

interface LiteralTypeDefinition<
  T extends string | number | boolean = string | number | boolean,
> extends HashbrownTypeDefinition {
  type: 'literal';
  value: T;
}

/**
 * @internal
 */
export interface LiteralTypeInternals<
  T extends string | number | boolean = string | number | boolean,
> extends HashbrownTypeInternals<T> {
  definition: LiteralTypeDefinition<T>;
}

/**
 * @public
 */
export interface LiteralType<
  T extends string | number | boolean = string | number | boolean,
> extends HashbrownType<T> {
  [internal]: LiteralTypeInternals<T>;
}

/**
 * @public
 */
export const LiteralType: HashbrownTypeCtor<LiteralType> =
  HashbrownTypeCtor<LiteralType>({
    name: 'Literal',
    toJsonSchemaImpl: (schema: any) => {
      return {
        type: typeof schema[internal].definition.value,
        const: schema[internal].definition.value,
        description: schema[internal].definition.description,
      };
    },
    toTypeScriptImpl: (schema: any) => {
      return JSON.stringify(schema[internal].definition.value);
    },
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (definition.value !== object) {
        throw new Error(
          `Expected the literal value ${JSON.stringify(definition.value)} at: ${path.join('.')}, but got ${JSON.stringify(object)}`,
        );
      }
    },
  });

/**
 * @public
 */
export function isLiteralType(type: HashbrownType): type is LiteralType {
  return type[internal].definition.type === 'literal';
}

/**
 * @public
 */
export function literal<T extends string>(value: T): LiteralType<T> {
  return new LiteralType({
    type: 'literal',
    description: `${value}`,
    value,
    streaming: false,
  }) as any;
}
/**
 * --------------------------------------
 * --------------------------------------
 *             Number Type
 * --------------------------------------
 * --------------------------------------
 */

interface NumberTypeDefinition extends HashbrownTypeDefinition {
  type: 'number';
  multipleOf?: number;
  maximum?: number;
  exclusiveMaximum?: number;
  minimum?: number;
  exclusiveMinimum?: number;
}

/**
 * @internal
 */
export interface NumberTypeInternals extends HashbrownTypeInternals<number> {
  definition: NumberTypeDefinition;
}

/**
 * @public
 */
export interface NumberType extends HashbrownType<number> {
  [internal]: NumberTypeInternals;
}

/**
 * @public
 */
export const NumberType: HashbrownTypeCtor<NumberType> =
  HashbrownTypeCtor<NumberType>({
    name: 'Number',
    toJsonSchemaImpl: scalarJsonSchema,
    toTypeScriptImpl: scalarTypeScript,
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (typeof object !== 'number') {
        throw new Error(`Expected a number at: ${path.join('.')}`);
      }
      validateNumberConstraints(definition, object, path);
    },
  });

/**
 * @public
 */
export function isNumberType(type: HashbrownType): type is NumberType {
  return type[internal].definition.type === 'number';
}

/**
 * @public
 */
export function number(description: string, constraints?: NumberConstraints) {
  return new NumberType({
    type: 'number',
    description,
    streaming: false,
    ...constraints,
  });
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Boolean Type
 * --------------------------------------
 * --------------------------------------
 */

interface BooleanTypeDefinition extends HashbrownTypeDefinition {
  type: 'boolean';
}

/**
 * @internal
 */
export interface BooleanTypeInternals extends HashbrownTypeInternals<boolean> {
  definition: BooleanTypeDefinition;
}

/**
 * @public
 */
export interface BooleanType extends HashbrownType<boolean> {
  [internal]: BooleanTypeInternals;
}

/**
 * @public
 */
export const BooleanType: HashbrownTypeCtor<BooleanType> =
  HashbrownTypeCtor<BooleanType>({
    name: 'Boolean',
    toJsonSchemaImpl: scalarJsonSchema,
    toTypeScriptImpl: scalarTypeScript,
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (typeof object !== 'boolean')
        throw new Error(`Expected a boolean at: ${path.join('.')}`);
    },
  });

/**
 * @public
 */
export function isBooleanType(type: HashbrownType): type is BooleanType {
  return type[internal].definition.type === 'boolean';
}

/**
 * @public
 */
export function boolean(description: string) {
  return new BooleanType({ type: 'boolean', description, streaming: false });
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Integer Type
 * --------------------------------------
 * --------------------------------------
 */

interface IntegerTypeDefinition extends HashbrownTypeDefinition {
  type: 'integer';
  multipleOf?: number;
  maximum?: number;
  exclusiveMaximum?: number;
  minimum?: number;
  exclusiveMinimum?: number;
}

/**
 * @internal
 */
export interface IntegerTypeInternals extends HashbrownTypeInternals<number> {
  definition: IntegerTypeDefinition;
}

/**
 * @public
 */
export interface IntegerType extends HashbrownType<number> {
  [internal]: IntegerTypeInternals;
}

/**
 * @public
 */
export const IntegerType: HashbrownTypeCtor<IntegerType> =
  HashbrownTypeCtor<IntegerType>({
    name: 'Integer',
    toJsonSchemaImpl: scalarJsonSchema,
    toTypeScriptImpl: scalarTypeScript,
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (typeof object !== 'number')
        throw new Error(`Expected a number at: ${path.join('.')}`);
      if (!Number.isInteger(object))
        throw new Error(`Expected an integer at: ${path.join('.')}`);
      validateNumberConstraints(definition, object, path);
    },
  });

/**
 * @public
 */
export function isIntegerType(type: HashbrownType): type is IntegerType {
  return type[internal].definition.type === 'integer';
}

/**
 * @public
 */
export function integer(description: string, constraints?: NumberConstraints) {
  return new IntegerType({
    type: 'integer',
    description,
    streaming: false,
    ...constraints,
  });
}

/** Convert a RegExp to its JSON Schema source. */
export function normalizeStringConstraints(
  constraints?: StringConstraintsInput,
): StringConstraints {
  if (!constraints) {
    return {};
  }

  const pattern =
    constraints.pattern instanceof RegExp
      ? constraints.pattern.source
      : constraints.pattern;

  return {
    pattern,
    format: constraints.format,
  };
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Object Type
 * --------------------------------------
 * --------------------------------------
 */

type ObjectTypeResult<T extends Record<string, any>> = string extends keyof T
  ? object
  : {} extends T
    ? object
    : Flatten<{
        -readonly [K in keyof T]: T[K][internal]['result'];
      }>;

interface ObjectTypeDefinition<
  out Shape extends Record<string, any> = Record<string, any>,
> extends HashbrownTypeDefinition {
  type: 'object';
  readonly shape: Shape;
}

/**
 * @internal
 */
export interface ObjectTypeInternals<
  Result extends Readonly<Record<string, any>>,
> extends HashbrownTypeInternals<ObjectTypeResult<Result>> {
  definition: ObjectTypeDefinition<Result>;
}

/**
 * @public
 */
export interface ObjectType<
  Result extends Readonly<Record<string, any>> = Readonly<Record<string, any>>,
> extends HashbrownType {
  [internal]: ObjectTypeInternals<Result>;
}

/**
 * @public
 */
export const ObjectType: HashbrownTypeCtor<ObjectType> = HashbrownTypeCtor({
  name: 'Object',
  toJsonSchemaImpl: (schema: any) => {
    return {
      type: 'object',
      // Properties is populated externally because we need to find loops
      properties: {},
      required: Object.keys(schema[internal].definition.shape),
      additionalProperties: false,
      description: schema[internal].definition.description,
    };
  },
  toTypeScriptImpl: (schema: any, pathSeen: Set<HashbrownType>) => {
    visitType(schema, pathSeen);

    const depth = pathSeen.size - 1;

    const entries = Object.entries(schema[internal].definition.shape);
    const lines = entries.map(([key, child]) => {
      // clone pathSeen for each branch
      return `${' '.repeat(depth + 2)}${key}: ${(child as any).toTypeScript(new Set(pathSeen))};`;
    });

    return `/* ${schema[internal].definition.description} */ {
${lines.join('\n')}
${' '.repeat(depth)}}`;
  },
  fromJsonAstImpl: (schema: any) => {
    return (input) => {
      const cache = ensureCache(input.cache);
      const node = getNode(input.nodes, input.rootId);
      if (!node || node.kind !== 'object') {
        return { result: { state: 'no-match' }, cache };
      }

      const isStreamingSchema = schema[internal].definition.streaming;
      const shape = schema[internal].definition.shape as Record<
        string,
        HashbrownType
      >;
      const shapeKeys = new Set(Object.keys(shape));
      const childMap: Record<string, number> = Object.create(null);

      for (let i = 0; i < node.keys.length; i += 1) {
        const key = node.keys[i];
        if (isForbiddenObjectKey(key)) {
          return { result: { state: 'no-match' }, cache };
        }

        if (!shapeKeys.has(key)) {
          return { result: { state: 'no-match' }, cache };
        }

        childMap[key] = node.children[i];
      }

      const resultValue: Record<string, JsonResolvedValue> = {};
      const cachedObject = readCacheValue(cache, node.id, input.schemaId, true);
      const cachedRecord =
        cachedObject &&
        typeof cachedObject === 'object' &&
        !Array.isArray(cachedObject)
          ? (cachedObject as Record<string, JsonResolvedValue>)
          : undefined;
      const resolvedRecord =
        node.value &&
        typeof node.value === 'object' &&
        !Array.isArray(node.value)
          ? (node.value as Record<string, JsonResolvedValue>)
          : undefined;
      let nextCache = cache;

      const getCachedValueForKey = (key: string) => {
        if (cachedRecord && key in cachedRecord) {
          return cachedRecord[key];
        }
        if (resolvedRecord && key in resolvedRecord) {
          return resolvedRecord[key];
        }
        return undefined;
      };

      for (const [key, childSchema] of Object.entries(shape)) {
        const childId = childMap[key];
        if (childId === undefined) {
          const initialized = initialStreamingValue(childSchema);
          if (initialized !== undefined) {
            const cachedValue = getCachedValueForKey(key);
            resultValue[key] = cachedValue ?? initialized;
            continue;
          }

          if (!isStreamingSchema) {
            return { result: { state: 'no-match' }, cache: nextCache };
          }
          continue;
        }

        const childOutput = resolveSchemaAtNode(
          childSchema,
          input,
          nextCache,
          childId,
        );

        if (childOutput.result.state === 'invalid') {
          return { result: { state: 'invalid' }, cache: childOutput.cache };
        }

        if (childOutput.result.state === 'no-match') {
          if (!isStreamingSchema) {
            return { result: { state: 'no-match' }, cache: childOutput.cache };
          }
          continue;
        }

        resultValue[key] = childOutput.result.value as JsonResolvedValue;
        nextCache = childOutput.cache;
      }

      let candidate = resultValue;
      if (node.value) {
        const reused = reuseCachedObject(node.value, resultValue);
        if (reused) {
          candidate = reused;
        }
      }

      const cached = readCacheValue(nextCache, node.id, input.schemaId, true);
      const reusedCached = reuseCachedObject(cached, candidate);
      const value = reusedCached ?? candidate;
      const updatedCache = writeCacheValue(
        nextCache,
        node.id,
        input.schemaId,
        true,
        value,
      );

      return { result: { state: 'match', value }, cache: updatedCache };
    };
  },
  validateImpl: (schema, definition, object, path) => {
    if (typeof object !== 'object' || object === null || Array.isArray(object))
      throw new Error(`Expected an object at: ${path.join('.')}`);

    const { shape } = definition;
    const isStreamingSchema = definition.streaming;
    const shapeKeys = new Set(Object.keys(shape));

    Object.keys(object).forEach((key) => {
      if (isForbiddenObjectKey(key)) {
        throw new Error(`Invalid object key "${key}" at: ${formatPath(path)}`);
      }
      if (!shapeKeys.has(key)) {
        throw new Error(
          `Unexpected object key "${key}" at: ${formatPath([...path, key])}`,
        );
      }
    });

    Object.entries<HashbrownType>(shape).forEach(([key, child]) => {
      if (isStreamingSchema && !(key in object)) {
        return;
      }

      child.validate(object[key as keyof typeof object], [...path, key]);
    });

    return object;
  },
});

/**
 * @public
 */
export function isObjectType(type: HashbrownType): type is ObjectType {
  return type[internal].definition.type === 'object';
}

/**
 * @public
 */
export function object<Shape extends Record<string, any>>(
  description: string,
  shape: Shape,
): ObjectType<CleanInterfaceShape<Shape>> {
  return new ObjectType({
    type: 'object',
    description,
    streaming: false,
    shape,
  }) as any;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Array Type
 * --------------------------------------
 * --------------------------------------
 */

interface ArrayTypeDefinition<
  out Item extends HashbrownType = HashbrownType,
> extends HashbrownTypeDefinition {
  type: 'array';
  element: Item;
  minItems?: number;
  maxItems?: number;
}

/**
 * @internal
 */
export interface ArrayTypeInternals<
  Item extends HashbrownType = HashbrownType,
> extends HashbrownTypeInternals<Item[internal]['result'][]> {
  definition: ArrayTypeDefinition<Item>;
}

/**
 * @public
 */
export interface ArrayType<
  Item extends HashbrownType = HashbrownType,
> extends HashbrownType {
  [internal]: ArrayTypeInternals<Item>;
}

/**
 * @public
 */
export const ArrayType: HashbrownTypeCtor<ArrayType> = HashbrownTypeCtor({
  name: 'Array',
  toJsonSchemaImpl: (schema: any) => {
    const definition = schema[internal].definition as ArrayTypeDefinition;
    const result: Record<string, unknown> = {
      type: 'array',
      // items is populated externally since we find loops and duplicated sections
      // through the whole schema
      items: [],
      description: definition.description,
    };
    if (definition.minItems !== undefined) {
      result['minItems'] = definition.minItems;
    }
    if (definition.maxItems !== undefined) {
      result['maxItems'] = definition.maxItems;
    }
    return result;
  },
  toTypeScriptImpl: (schema: any, pathSeen: Set<HashbrownType>) => {
    visitType(schema, pathSeen);

    return `/* ${schema[internal].definition.description} */ Array<${schema[
      internal
    ].definition.element.toTypeScript(new Set(pathSeen))}>`;
  },
  fromJsonAstImpl: (schema: any) => {
    return (input) => {
      const cache = ensureCache(input.cache);
      const node = getNode(input.nodes, input.rootId);
      if (!node || node.kind !== 'array') {
        return { result: { state: 'no-match' }, cache };
      }

      const isStreamingSchema = schema[internal].definition.streaming;
      if (!isStreamingSchema && node.status !== 'complete') {
        return { result: { state: 'no-match' }, cache };
      }

      const elementSchema = schema[internal].definition.element;
      const values: JsonResolvedValue[] = [];
      let nextCache = cache;

      for (const childId of node.children) {
        const childOutput = resolveSchemaAtNode(
          elementSchema,
          input,
          nextCache,
          childId,
        );

        if (childOutput.result.state === 'invalid') {
          return { result: { state: 'invalid' }, cache: childOutput.cache };
        }

        if (childOutput.result.state === 'no-match') {
          if (!isStreamingSchema) {
            return { result: { state: 'no-match' }, cache: childOutput.cache };
          }
          continue;
        }

        values.push(childOutput.result.value as JsonResolvedValue);
        nextCache = childOutput.cache;
      }

      let candidate = values;
      if (Array.isArray(node.value)) {
        const reused = reuseCachedArray(node.value, values);
        if (reused) {
          candidate = reused;
        }
      }

      const cached = readCacheValue(nextCache, node.id, input.schemaId, true);
      const reusedCached = reuseCachedArray(cached, candidate);
      const value = reusedCached ?? candidate;
      const updatedCache = writeCacheValue(
        nextCache,
        node.id,
        input.schemaId,
        true,
        value,
      );

      return { result: { state: 'match', value }, cache: updatedCache };
    };
  },
  validateImpl: (schema, definition, object, path) => {
    if (!Array.isArray(object))
      throw new Error(`Expected an array at: ${formatPath(path)}`);

    if (
      definition.minItems !== undefined &&
      object.length < definition.minItems
    ) {
      throw new Error(
        `Expected at least ${definition.minItems} items at: ${formatPath(path)}`,
      );
    }

    if (
      definition.maxItems !== undefined &&
      object.length > definition.maxItems
    ) {
      throw new Error(
        `Expected at most ${definition.maxItems} items at: ${formatPath(path)}`,
      );
    }

    object.forEach((item) => {
      definition.element.validate(item, path);
    });
  },
});

/**
 * @public
 */
export function isArrayType(type: HashbrownType): type is ArrayType {
  return type[internal].definition.type === 'array';
}

/**
 * @public
 */
export function array<Item extends HashbrownType>(
  description: string,
  item: Item,
  constraints?: { minItems?: number; maxItems?: number },
): ArrayType<Item> {
  return new ArrayType({
    type: 'array',
    description,
    streaming: false,
    element: item,
    ...constraints,
  }) as any;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Any-Of Type
 * --------------------------------------
 * --------------------------------------
 */

/** A single required wire key with a unique string literal per object. */
type Discriminator = {
  readonly key: string;
  readonly index: ReadonlyMap<string, number>;
};

const discriminators = new WeakMap<
  readonly HashbrownType[],
  Discriminator | null
>();

/** A node adds local completion metadata without changing its wire shape. */
function wireShape(schema: HashbrownType): HashbrownType {
  return isNodeType(schema)
    ? wireShape(schema[internal].definition.inner)
    : schema;
}

/** Find a shared literal key in declaration order, once per union. */
export function discriminator(options: readonly HashbrownType[]) {
  const cached = discriminators.get(options);
  if (cached !== undefined) return cached;
  const objects = options.map(wireShape);
  if (objects.length && objects.every(isObjectType)) {
    for (const key of Object.keys(objects[0][internal].definition.shape)) {
      const index = new Map<string, number>();
      for (const object of objects) {
        const shape = object[internal].definition.shape;
        if (!Object.hasOwn(shape, key)) break;
        const field = wireShape(shape[key]);
        if (!isLiteralType(field)) break;
        const value = field[internal].definition.value;
        if (typeof value !== 'string' || index.has(value)) break;
        index.set(value, index.size);
      }
      if (index.size === options.length) {
        const selector = { key, index };
        discriminators.set(options, selector);
        return selector;
      }
    }
  }
  discriminators.set(options, null);
  return null;
}

/** A number selects a branch, null rules out the union and undefined leaves it open. */
export function streamingBranch(
  options: readonly HashbrownType[],
  nodes: AstNode[],
  id: number | null,
) {
  const selector = discriminator(options);
  if (!selector) return undefined;
  const node = getNode(nodes, id);
  if (!node || node.kind !== 'object') return undefined;
  const tag = nodes[node.children[node.keys.lastIndexOf(selector.key)]];
  if (tag?.status !== 'complete')
    return node.status === 'complete' ? null : undefined;
  return typeof tag.value === 'string'
    ? (selector.index.get(tag.value) ?? null)
    : null;
}

/** An object with a complete conflicting literal cannot be a provisional union member. */
export function conflictsWithLiteral(
  option: HashbrownType,
  nodes: AstNode[],
  id: number | null,
): boolean {
  const node = getNode(nodes, id);
  const object = wireShape(option);
  if (node?.kind !== 'object' || !isObjectType(object)) return false;
  const fields = object[internal].definition.shape;
  return node.keys.some((key, i) => {
    const child = nodes[node.children[i]];
    if (child?.status !== 'complete' || !Object.hasOwn(fields, key))
      return false;
    const field = wireShape(fields[key]);
    return (
      isLiteralType(field) && field[internal].definition.value !== child.value
    );
  });
}

interface AnyOfTypeDefinition<
  Options extends readonly HashbrownType[] = readonly HashbrownType[],
> extends HashbrownTypeDefinition {
  type: 'any-of';
  options: Options;
}

/**
 * @internal
 */
export interface AnyOfTypeInternals<
  Options extends readonly HashbrownType[],
> extends HashbrownTypeInternals<Options[number][internal]['result']> {
  definition: AnyOfTypeDefinition<Options>;
}

/**
 * @public
 */
export interface AnyOfType<
  Options extends readonly HashbrownType[] = readonly HashbrownType[],
> extends HashbrownType<Options[number][internal]['result']> {
  [internal]: AnyOfTypeInternals<Options>;
}

/**
 * @public
 */
export const AnyOfType: HashbrownTypeCtor<AnyOfType> = HashbrownTypeCtor({
  name: 'AnyOfType',
  toJsonSchemaImpl: (schema: any) => {
    return {
      anyOf: [],
    };
  },
  toTypeScriptImpl: (schema: any, pathSeen: Set<HashbrownType>) => {
    visitType(schema, pathSeen);

    return `/* ${schema[internal].definition.description} */ (${schema[
      internal
    ].definition.options
      .map((opt: any) => opt.toTypeScript(new Set(pathSeen)))
      .join(' | ')})`;
  },
  fromJsonAstImpl: (schema: any) => {
    return (input) => {
      let nextCache = ensureCache(input.cache);
      let invalidCount = 0;
      const options: readonly HashbrownType[] =
        schema[internal].definition.options;
      const index = streamingBranch(options, input.nodes, input.rootId);
      if (index === null)
        return { result: { state: 'no-match' }, cache: nextCache };
      if (index !== undefined)
        return resolveSchemaAtNode(
          options[index],
          input,
          nextCache,
          input.rootId,
        );

      for (const option of options) {
        if (conflictsWithLiteral(option, input.nodes, input.rootId)) continue;
        const output = resolveSchemaAtNode(
          option,
          input,
          nextCache,
          input.rootId,
        );

        nextCache = output.cache;

        if (output.result.state === 'match') {
          return output;
        }

        if (output.result.state === 'invalid') {
          invalidCount += 1;
        }
      }

      if (invalidCount === options.length) {
        return { result: { state: 'invalid' }, cache: nextCache };
      }

      return { result: { state: 'no-match' }, cache: nextCache };
    };
  },
  validateImpl: (schema, definition, object, path) => {
    const { options } = definition;

    const selector = discriminator(options);
    if (
      selector &&
      object &&
      typeof object === 'object' &&
      Object.hasOwn(object, selector.key)
    ) {
      const tag = Reflect.get(object, selector.key);
      const index =
        typeof tag === 'string' ? selector.index.get(tag) : undefined;
      if (index === undefined)
        throw new Error(
          'Expected a known discriminator at: ' +
            formatPath([...path, selector.key]),
        );
      return options[index].validate(object, path);
    }
    for (const option of options) {
      try {
        option.validate(object, path);
        return;
      } catch {
        // A different option may accept the same JSON.
      }
    }
    throw new Error(
      'All options in anyOf failed parsing at: ' + path.join('.'),
    );
  },
});

/**
 * @public
 */
export function isAnyOfType(type: HashbrownType): type is AnyOfType {
  return type[internal].definition.type === 'any-of';
}

/**
 * @public
 */
export function isNodeType(type: HashbrownType): type is NodeType {
  return type[internal].definition.type === 'node';
}

/**
 * Try matching shapes in order. A distinct string literal on every object
 * selects its branch as soon as that field closes. Use parseAsync to apply
 * custom validators and transforms to the completed value.
 *
 * @public
 */
export function anyOf<const Options extends readonly HashbrownType[]>(
  options: Options,
): AnyOfType<Options> {
  return new AnyOfType({
    type: 'any-of',
    description: 'any-of',
    options,
    streaming: false,
  }) as AnyOfType<Options>;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Node Type
 * --------------------------------------
 * --------------------------------------
 */

type NodeResult<Inner extends HashbrownType> = {
  complete: boolean;
  partialValue: JsonResolvedValue;
  value?: Inner[internal]['result'];
};

interface NodeTypeDefinition<
  Inner extends HashbrownType = HashbrownType,
> extends HashbrownTypeDefinition {
  type: 'node';
  inner: Inner;
}

/**
 * @internal
 */
export interface NodeTypeInternals<
  Inner extends HashbrownType = HashbrownType,
> extends HashbrownTypeInternals<NodeResult<Inner>> {
  definition: NodeTypeDefinition<Inner>;
}

/**
 * @public
 */
export interface NodeType<
  Inner extends HashbrownType = HashbrownType,
> extends HashbrownType<NodeResult<Inner>> {
  [internal]: NodeTypeInternals<Inner>;
}

/**
 * @public
 */
export const NodeType: HashbrownTypeCtor<NodeType> = HashbrownTypeCtor({
  name: 'Node',
  toJsonSchemaImpl: (schema: any) => {
    return schema[internal].definition.inner.toJsonSchema();
  },
  toTypeScriptImpl: (schema: any, pathSeen: Set<HashbrownType>) => {
    return schema[internal].definition.inner.toTypeScript(pathSeen);
  },
  fromJsonAstImpl: (schema: any) => {
    return (input) => {
      const cache = ensureCache(input.cache);
      const node = getNode(input.nodes, input.rootId);
      if (!node) {
        return { result: { state: 'no-match' }, cache };
      }

      const innerSchema = schema[internal].definition.inner;
      const innerOutput = resolveSchemaAtNode(
        innerSchema,
        input,
        cache,
        node.id,
      );

      if (innerOutput.result.state === 'invalid') {
        return { result: { state: 'invalid' }, cache: innerOutput.cache };
      }

      const value =
        innerOutput.result.state === 'match'
          ? innerOutput.result.value
          : undefined;

      return {
        result: {
          state: 'match',
          value: {
            complete: node.status === 'complete',
            partialValue: node.value,
            value,
          },
        },
        cache: innerOutput.cache,
      };
    };
  },
  validateImpl: (schema, definition, object, path) => {
    if (!object || typeof object !== 'object') {
      throw new Error('Expected node value to be an object.');
    }

    const node = object as {
      complete?: unknown;
      partialValue?: unknown;
      value?: unknown;
    };

    const isNodeWrapper = 'complete' in node || 'partialValue' in node;

    if (isNodeWrapper) {
      if (typeof node.complete !== 'boolean') {
        throw new Error('Expected node.complete to be a boolean.');
      }

      if (!('partialValue' in node)) {
        throw new Error('Expected node.partialValue to be present.');
      }

      if ('value' in node && node.value !== undefined) {
        definition.inner.validate(node.value, [...path, 'value']);
      }

      return;
    }

    definition.inner.validate(object, path);
  },
});

/**
 * @public
 */
export function node<Inner extends HashbrownType>(
  inner: Inner,
): NodeType<Inner> {
  return new NodeType({
    type: 'node',
    description: inner[internal].definition.description,
    streaming: true,
    inner,
  }) as any;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Enum Type
 * --------------------------------------
 * --------------------------------------
 */

/**
 * @internal
 */
interface EnumTypeDefinition<
  out Entries extends readonly any[],
> extends HashbrownTypeDefinition {
  type: 'enum';
  entries: Entries;
  /**
   * Optional per-entry descriptions, keyed by entry value.
   */
  entryDescriptions?: Readonly<Record<string, string>>;
}

/**
 * @internal
 */
export interface EnumTypeInternals<
  Result extends readonly any[],
> extends HashbrownTypeInternals<Result[number]> {
  definition: EnumTypeDefinition<Result>;
}

/**
 * @public
 */
export interface EnumType<
  Entries extends readonly string[] = readonly string[],
> extends HashbrownType {
  /**
   * @internal
   */
  [internal]: EnumTypeInternals<Entries>;
}

/**
 * @public
 */
export const EnumType: HashbrownTypeCtor<EnumType> =
  HashbrownTypeCtor<EnumType>({
    name: 'Enum',
    toJsonSchemaImpl: (schema: any) => {
      const { entries, entryDescriptions, description } =
        schema[internal].definition;
      if (entryDescriptions) {
        const lines = entries.map(
          (entry: string) => `- ${entry}: ${entryDescriptions[entry]}`,
        );
        return {
          type: 'string',
          enum: entries,
          description: `${description}\n\n${lines.join('\n')}`,
        };
      }
      return {
        type: 'string',
        enum: entries,
        description,
      };
    },
    toTypeScriptImpl: (schema: any) => {
      return schema[internal].definition.entries
        .map((e: any) => `"${e}"`)
        .join(' | ');
    },
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (typeof object !== 'string')
        throw new Error(`Expected a string at: ${path.join('.')}`);
      if (!definition.entries.includes(object))
        throw new Error(`Expected an enum value at: ${path.join('.')}`);
    },
  });

/**
 * @public
 */
export function isEnumType(type: HashbrownType): type is EnumType {
  return type[internal].definition.type === 'enum';
}

/**
 * Creates a string enumeration schema.
 *
 * Pass an array of entries, or a record mapping each entry to a description
 * of what it means. The JSON Schema stays provider-safe: it emits a plain
 * `enum`, and the entry descriptions are appended to the description as a
 * `- key: description` list.
 *
 * @public
 * @param description - Description of the enumeration.
 * @param entries - The allowed values, or a record of value to description.
 * @returns An enumeration schema.
 */
export function enumeration<const Entries extends readonly string[]>(
  description: string,
  entries: [...Entries],
): EnumType<Entries>;
/**
 * Creates a string enumeration schema from a record of entry descriptions.
 *
 * The record keys become the allowed values, in declared order. The JSON
 * Schema emits a plain `enum` with the descriptions appended to the schema
 * description as a `- key: description` list.
 *
 * @public
 * @param description - Description of the enumeration.
 * @param entries - A record mapping each allowed value to its description.
 * @returns An enumeration schema.
 *
 * @example
 * ```ts
 * const kind = s.enumeration('Kind', { jet: 'Jets', rotor: 'Helicopters' });
 * ```
 */
export function enumeration<const Entry extends string>(
  description: string,
  entries: Record<Entry, string>,
): EnumType<Entry[]>;
export function enumeration(
  description: string,
  entries: readonly string[] | Record<string, string>,
): EnumType {
  if (Array.isArray(entries)) {
    return new EnumType({
      type: 'enum',
      description,
      entries,
      streaming: false,
    }) as any;
  }
  const record = entries as Record<string, string>;
  return new EnumType({
    type: 'enum',
    description,
    entries: Object.keys(record),
    entryDescriptions: { ...record },
    streaming: false,
  }) as any;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Null Type
 * --------------------------------------
 * --------------------------------------
 */

interface NullTypeDefinition extends HashbrownTypeDefinition {
  type: 'null';
}

/**
 * @internal
 */
export interface NullTypeInternals extends HashbrownTypeInternals<null> {
  definition: NullTypeDefinition;
}

/**
 * @public
 */
export interface NullType extends HashbrownType<null> {
  [internal]: NullTypeInternals;
}

/**
 * @public
 */
export const NullType: HashbrownTypeCtor<NullType> =
  HashbrownTypeCtor<NullType>({
    name: 'Null',
    toJsonSchemaImpl: scalarJsonSchema,
    toTypeScriptImpl: scalarTypeScript,
    fromJsonAstImpl: scalarParser,
    validateImpl: (schema, definition, object, path) => {
      if (object !== null)
        throw new Error(`Expected a null at: ${path.join('.')}`);
    },
  });

/**
 * @public
 */
export function isNullType(type: HashbrownType): type is NullType {
  return type[internal].definition.type === 'null';
}

/**
 * @public
 */
export function nullish(): NullType {
  return new NullType({ type: 'null', description: '', streaming: false });
}

/**
 * --------------------------------------
 * --------------------------------------
 *           Streaming Helpers
 * --------------------------------------
 * --------------------------------------
 */
export function isStreaming(schema: HashbrownType): boolean {
  return schema[internal].definition.streaming;
}

/**
 * @public
 */
export function isHashbrownType(type: any): type is HashbrownType {
  return type?.[internal] !== undefined;
}

/**
 * --------------------------------------
 * --------------------------------------
 *             Type Utilities
 * --------------------------------------
 * --------------------------------------
 */

/**
 * @public
 */
export type Infer<T extends HashbrownType> =
  T extends CustomType<unknown, unknown, infer Result>
    ? Result
    : T extends NodeType<infer Inner>
      ? {
          complete: boolean;
          partialValue: JsonResolvedValue;
          value?: Infer<Inner>;
        }
      : T extends ObjectType<infer Shape>
        ? [keyof Shape] extends [never]
          ? object
          : string extends keyof Shape
            ? object
            : { -readonly [K in keyof Shape]: Infer<Shape[K]> }
        : T extends ArrayType<infer Item>
          ? Infer<Item>[]
          : T extends AnyOfType<infer Options>
            ? Infer<Options[number]>
            : T[internal]['result'];

/** The value a schema can display while a response is still streaming.
 * @public
 */
export type InferPreview<T extends HashbrownType | StandardJSONSchemaV1> =
  T extends StandardJSONSchemaV1
    ? StandardJSONSchemaV1.InferInput<T>
    : T extends CustomType<unknown, infer Preview, unknown>
      ? Preview
      : T extends NodeType<infer Inner>
        ? {
            complete: boolean;
            partialValue: JsonResolvedValue;
            value?: InferPreview<Inner>;
          }
        : T extends ObjectType<infer Shape>
          ? [keyof Shape] extends [never]
            ? object
            : string extends keyof Shape
              ? object
              : T[internal]['definition']['streaming'] extends true
                ? { -readonly [K in keyof Shape]?: InferPreview<Shape[K]> }
                : { -readonly [K in keyof Shape]: InferPreview<Shape[K]> }
          : T extends ArrayType<infer Item>
            ? InferPreview<Item>[]
            : T extends AnyOfType<infer Options>
              ? InferPreview<Options[number]>
              : T extends HashbrownType
                ? T[internal]['result']
                : never;

/**
 * @internal
 */
export type SchemaForUnion<T> = AnyOfType<
  UnionToTuple<T> extends infer U
    ? U extends any[]
      ? { [K in keyof U]: Schema<U[K]> }
      : never
    : never
>;

/**
 * @public
 */
export type Schema<T> =
  IsStringUnion<T> extends true
    ? [T] extends [string]
      ? UnionToTuple<T> extends infer U
        ? U extends string[]
          ? EnumType<U>
          : never
        : never
      : never
    : IsUnion<T> extends true
      ? SchemaForUnion<T>
      : T extends Array<infer U>
        ? ArrayType<Schema<U>>
        : T extends string
          ? string extends T
            ? StringType
            : LiteralType<T>
          : T extends number
            ? NumberType
            : T extends boolean
              ? BooleanType
              : T extends null
                ? NullType
                : T extends object
                  ? ObjectType<{ [K in keyof T]: Schema<T[K]> }>
                  : never;

type R = Schema<'a' | 'b'>;
