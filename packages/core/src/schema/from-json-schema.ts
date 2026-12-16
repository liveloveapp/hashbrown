import {
  anyOf,
  array,
  boolean,
  enumeration,
  type HashbrownType,
  integer,
  isForbiddenObjectKey,
  LiteralType,
  nullish,
  number,
  numberConstraintKeys,
  object,
  string,
  type StringFormat,
} from './base';

type JsonSchema = Record<string, unknown> & {
  type?: string;
  anyOf?: unknown[];
  const?: unknown;
  enum?: unknown[];
  pattern?: unknown;
  format?: unknown;
  multipleOf?: unknown;
  maximum?: unknown;
  exclusiveMaximum?: unknown;
  minimum?: unknown;
  exclusiveMinimum?: unknown;
  properties?: Record<string, unknown> | undefined;
  required?: unknown;
  additionalProperties?: unknown;
  items?: unknown;
  minItems?: unknown;
  maxItems?: unknown;
  description?: unknown;
};

const ALLOWED_STRING_FORMATS = new Set<StringFormat>([
  'date-time',
  'time',
  'date',
  'duration',
  'email',
  'hostname',
  'ipv4',
  'ipv6',
  'uuid',
]);

const annotations = ['$schema', '$id', 'description'];
const numericKeywords = ['type', ...numberConstraintKeys];
const keywords: Record<string, readonly string[]> = {
  anyOf: ['anyOf'],
  const: ['const', 'type'],
  enum: ['enum', 'type'],
  string: ['type', 'pattern', 'format'],
  integer: numericKeywords,
  number: numericKeywords,
  boolean: ['type'],
  null: ['type'],
  object: ['type', 'properties', 'required', 'additionalProperties'],
  array: ['type', 'items', 'minItems', 'maxItems'],
};

/**
 * Converts the supported subset of JSON Schema Draft 7 to a Skillet schema.
 *
 * Objects must require every property and set `additionalProperties` to false.
 * Use `anyOf` with a null branch for nullable fields. The result type is
 * unknown because the definition is read at runtime.
 *
 * @example
 * ```ts
 * const city = s.fromJsonSchema({ type: 'string', pattern: '^[A-Z]' });
 * city.validate('Portland');
 * ```
 *
 * @param schema - The JSON Schema to convert.
 * @returns A Skillet schema derived from the JSON Schema.
 * @throws If the JSON Schema uses unsupported keywords or shapes.
 *
 * @public
 */
export function fromJsonSchema(schema: Record<string, unknown>): HashbrownType {
  return parseSchema(schema, []);
}

function parseSchema(
  schema: Record<string, unknown>,
  path: string[],
): HashbrownType {
  assertIsObjectSchema(schema, path);
  // Use the same allowlist for every occurrence, including nested branches.
  const keyword = ['anyOf', 'const', 'enum'].find((key) =>
    Object.hasOwn(schema, key),
  );
  const kind = keyword ?? schema['type'];
  if (!keyword && (kind === 'anyOf' || kind === 'const' || kind === 'enum'))
    fail(path, 'Unsupported JSON Schema type');
  const allowed =
    typeof kind === 'string' && Object.hasOwn(keywords, kind)
      ? keywords[kind]
      : ['type'];
  for (const key of Object.keys(schema)) {
    if (!annotations.includes(key) && !allowed.includes(key)) {
      fail(path, `Unsupported JSON Schema keyword "${key}"`);
    }
  }

  switch (kind) {
    case 'anyOf': {
      const options = schema['anyOf'];
      if (!Array.isArray(options) || !options.length)
        fail(path, '"anyOf" must be a non-empty array');
      return anyOf(
        options.map((entry, i) => parseSchema(entry, [...path, `anyOf[${i}]`])),
      );
    }
    case 'const':
      return createLiteral(
        checkLiteral(schema['const'], schema['type'], 'const', path),
      );
    case 'enum': {
      const entries = schema['enum'];
      if (!Array.isArray(entries) || !entries.length)
        fail(path, '"enum" must be a non-empty array');
      const values = entries.map((entry) =>
        checkLiteral(entry, schema['type'], 'enum', path),
      );
      return values.every((value) => typeof value === 'string')
        ? enumeration(getDescription(schema, 'Enum'), values)
        : anyOf(values.map(createLiteral));
    }
    case 'string':
      return parseString(schema, path);
    case 'number':
    case 'integer':
      return parseNumber(schema, path, kind);
    case 'boolean':
      return boolean(getDescription(schema, 'Boolean'));
    case 'null':
      return nullish();
    case 'object':
      return parseObject(schema, path);
    case 'array':
      return parseArray(schema, path);
    default:
      fail(
        path,
        typeof kind === 'string'
          ? `Unsupported JSON Schema type "${kind}"`
          : 'Unsupported JSON Schema type',
      );
  }
}

/** Apply the declared JSON type to each literal before constructing a union. */
function checkLiteral(
  value: unknown,
  type: unknown,
  keyword: 'enum' | 'const',
  path: string[],
) {
  if (
    typeof value !== 'string' &&
    typeof value !== 'boolean' &&
    typeof value !== 'number'
  )
    fail(path, `"${keyword}" requires a string, number or boolean`);
  if (
    type !== undefined &&
    (type === 'integer' ? !Number.isInteger(value) : type !== typeof value)
  )
    fail(path, `"${keyword}" type mismatch`);
  return value;
}

function parseString(schema: JsonSchema, path: string[]): HashbrownType {
  const pattern = schema.pattern;
  if (pattern !== undefined && typeof pattern !== 'string') {
    fail(path, `"pattern" must be a string`);
  }

  const format = schema.format;
  if (format !== undefined) {
    if (
      typeof format !== 'string' ||
      !ALLOWED_STRING_FORMATS.has(format as StringFormat)
    ) {
      fail(path, `Unsupported string format "${String(format)}"`);
    }
  }

  return string(getDescription(schema, 'String'), {
    pattern: pattern ?? undefined,
    format: format as StringFormat | undefined,
  });
}

function parseNumber(
  schema: JsonSchema,
  path: string[],
  kind: 'number' | 'integer',
): HashbrownType {
  const constraints: Partial<
    Record<(typeof numberConstraintKeys)[number], number>
  > = {};
  for (const key of numberConstraintKeys) {
    constraints[key] = parseNumberConstraint(schema[key], key, path);
  }

  if (kind === 'integer') {
    return integer(getDescription(schema, 'Integer'), constraints);
  }

  return number(getDescription(schema, 'Number'), constraints);
}

function parseObject(schema: JsonSchema, path: string[]): HashbrownType {
  if (schema.additionalProperties !== false) {
    fail(path, `"additionalProperties" must be false`);
  }

  if (
    !schema.properties ||
    typeof schema.properties !== 'object' ||
    Array.isArray(schema.properties)
  ) {
    fail(path, `"properties" must be an object`);
  }

  if (!Array.isArray(schema.required)) {
    fail(path, `"required" must be an array`);
  }

  const keys = Object.keys(schema.properties);
  const requiredSet = new Set(schema.required);

  if (schema.required.length !== keys.length) {
    fail(path, `All object properties must be required`);
  }

  const shape: Record<string, HashbrownType> = {};
  for (const key of keys) {
    if (isForbiddenObjectKey(key)) fail(path, `Reserved property "${key}"`);
    if (!requiredSet.has(key)) {
      fail(path, `Missing required property "${key}"`);
    }
    const value = schema.properties[key];
    shape[key] = parseSchema(value as Record<string, unknown>, [...path, key]);
  }

  return object(getDescription(schema, 'Object'), shape);
}

function parseArray(schema: JsonSchema, path: string[]): HashbrownType {
  const items = schema.items;
  const minItems = parseArrayCountConstraint(schema.minItems, 'minItems', path);
  const maxItems = parseArrayCountConstraint(schema.maxItems, 'maxItems', path);
  if (minItems !== undefined && maxItems !== undefined && minItems > maxItems) {
    fail(path, `"minItems" cannot exceed "maxItems"`);
  }

  const element = parseSchema(items as Record<string, unknown>, [
    ...path,
    'items',
  ]);
  return array(getDescription(schema, 'Array'), element, {
    minItems,
    maxItems,
  });
}

function parseNumberConstraint(
  value: unknown,
  name: string,
  path: string[],
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || Number.isNaN(value)) {
    fail(path, `"${name}" must be a number`);
  }

  return value;
}

function parseArrayCountConstraint(
  value: unknown,
  name: string,
  path: string[],
): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'number' || !Number.isInteger(value)) {
    fail(path, `"${name}" must be an integer`);
  }

  if (value < 0) {
    fail(path, `"${name}" must be non-negative`);
  }

  return value;
}

function assertIsObjectSchema(schema: Record<string, unknown>, path: string[]) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    fail(path, `Expected a JSON Schema object`);
  }
}

function getDescription(schema: JsonSchema, fallback: string): string {
  if (
    typeof schema.description === 'string' &&
    schema.description.trim().length > 0
  ) {
    return schema.description;
  }

  return fallback;
}

/** Include the precise location of an unsupported keyword or invalid shape. */
function fail(path: string[], message: string): never {
  throw new Error(
    `${message} at ${path.length ? path.join('.') : 'schema root'}.`,
  );
}

function createLiteral(value: string | number | boolean): HashbrownType {
  return new LiteralType({
    type: 'literal',
    description: `${value}`,
    value,
    streaming: false,
  }) as HashbrownType;
}
