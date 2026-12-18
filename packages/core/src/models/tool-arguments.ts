import { s } from '../schema';
import { PRIMITIVE_WRAPPER_FIELD_NAME } from '../schema/constants';
import { wireRootType } from '../schema/preview';
import type { JsonValue } from '../utils';

/** Decode the recorded JSON without running user validators or transforms. */
export function decodeToolArguments(
  raw: string,
  schema: s.SchemaInput,
): JsonValue {
  const root = s.isHashbrownType(schema) ? wireRootType(schema) : undefined;
  let args: JsonValue;
  try {
    args = JSON.parse(raw);
  } catch {
    throw new SyntaxError('Invalid tool arguments.');
  }
  if (
    typeof args === 'string' &&
    (root === undefined || root === 'object' || root === 'array')
  ) {
    // Older transports occasionally double-encode object arguments.
    try {
      args = JSON.parse(args);
    } catch {
      /* Keep the original string. */
    }
  }
  if (
    root &&
    root !== 'object' &&
    root !== 'any-of' &&
    args &&
    typeof args === 'object' &&
    Object.keys(args).length === 1 &&
    Object.hasOwn(args, PRIMITIVE_WRAPPER_FIELD_NAME)
  ) {
    return Reflect.get(args, PRIMITIVE_WRAPPER_FIELD_NAME);
  }
  return args;
}
