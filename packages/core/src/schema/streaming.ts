/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  ArrayType,
  HashbrownType,
  normalizeStringConstraints,
  ObjectType,
  StringConstraintsInput,
  StringType,
} from './base';
import { CleanInterfaceShape } from '../utils/types';

/**
 * A string that can deliver decoded text before its closing quote.
 * @public
 */
export type StreamingString = StringType & {
  readonly '~schema': { readonly definition: { readonly streaming: true } };
};

/**
 * @public
 */
export function string(
  description: string,
  constraints?: StringConstraintsInput,
): StreamingString {
  const normalized = normalizeStringConstraints(constraints);
  return new StringType({
    type: 'string',
    description,
    streaming: true,
    ...normalized,
  }) as StreamingString;
}

/**
 * @public
 */
export function object<Shape extends Record<string, any>>(
  description: string,
  shape: Shape,
): ObjectType<CleanInterfaceShape<Shape>> & {
  readonly '~schema': { readonly definition: { readonly streaming: true } };
} {
  return new ObjectType({
    type: 'object',
    description,
    streaming: true,
    shape,
  }) as any;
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
    streaming: true,
    element: item,
    ...constraints,
  }) as any;
}
