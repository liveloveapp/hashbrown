import {
  type HashbrownType,
  type Infer,
  type InferPreview,
  isHashbrownType,
  isStreaming,
  isStringType,
} from './base';
import type { StreamingString } from './streaming';
import type { InferSchemaInput, StandardTypedV1 } from './standard-json-schema';

/** A failed validation relative to the original JSON document.
 * @public
 */
export interface ValidationIssue {
  readonly message: string;
  readonly path: readonly (string | number)[];
  /** Branch indexes, outermost first, when every viable union member failed. */
  readonly branches?: readonly number[];
}

/** Context supplied to a custom check or transformation.
 * @public
 */
export interface ValidationContext {
  readonly signal: AbortSignal;
  /** Report a problem relative to this occurrence of the schema. */
  addIssue(issue: {
    readonly message: string;
    readonly path?: readonly (string | number)[];
  }): void;
}

/** The subset of the Standard Schema V1 result consumed by Skillet.
 * @public
 */
export type StandardValidationResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | {
      readonly issues: readonly {
        readonly message: string;
        readonly path?: readonly (
          PropertyKey | { readonly key: PropertyKey }
        )[];
      }[];
    };

/** A structural Standard Schema V1 validator. No library import is required.
 * @public
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': StandardTypedV1.Props<Input, Output> & {
    readonly validate: (
      value: unknown,
    ) =>
      | StandardValidationResult<Output>
      | Promise<StandardValidationResult<Output>>;
  };
}

/** A Skillet wire shape with a separate preview and completed output.
 * @public
 */
export interface CustomType<Json, Preview, Result> extends HashbrownType<Json> {
  readonly '~custom': {
    readonly types?: { readonly preview: Preview; readonly result: Result };
    readonly restore: 'manual' | 'automatic';
  };
}

/**
 * A synchronous incremental projection of a decoded streaming string.
 * @public
 */
export interface StringProcessor<State, Preview> {
  readonly initial: () => State;
  readonly update: (state: State, chunk: { readonly delta: string }) => State;
  readonly finish?: (state: State) => State;
  readonly preview: (state: State) => Preview | undefined;
}

/** Options for processing the completed value after its children succeed.
 * @public
 */
export type CustomOptions<
  Shape extends HashbrownType,
  Result,
  Preview = InferPreview<Shape>,
  State = unknown,
  ValidatorInput = unknown,
> = {
  readonly schema: Shape extends CustomType<unknown, unknown, unknown>
    ? never
    : Shape;
  /** Opt in only when rechecking a saved value is safe and deterministic. */
  readonly restore?: 'manual' | 'automatic';
} & (
  | {
      readonly preview?: (value: InferPreview<Shape>) => Preview | undefined;
      readonly stream?: never;
    }
  | {
      readonly preview?: never;
      readonly stream: Shape extends StreamingString
        ? StringProcessor<State, Preview>
        : never;
    }
) &
  (
    | {
        readonly validate?: (
          value: Infer<Shape>,
          ctx: ValidationContext,
        ) => void | Promise<void>;
        readonly transform?: (
          value: Infer<Shape>,
          ctx: ValidationContext,
        ) => Result | Promise<Result>;
        readonly validator?: never;
      }
    | {
        readonly validate?: never;
        readonly transform?: never;
        readonly validator: StandardSchemaV1<ValidatorInput, Result> &
          ([Infer<Shape>] extends [ValidatorInput] ? unknown : never);
      }
  );

type RuntimeOptions = Omit<CustomOptions<HashbrownType, unknown>, 'stream'> & {
  readonly stream?: StringProcessor<unknown, unknown>;
};
const customizations = new WeakMap<HashbrownType, RuntimeOptions>();

/** Read the callbacks attached to one wire schema without exposing them in JSON. */
export function customization(schema: HashbrownType) {
  return customizations.get(schema);
}

/**
 * Attach application validation or a transformation to a Skillet shape.
 * Calling the returned schema's validate method still checks only its wire shape.
 * Use parseAsync for the completed result.
 * @public
 */
export function custom<
  Shape extends HashbrownType,
  Result = Infer<Shape>,
  State = unknown,
  Preview = InferPreview<Shape>,
  ValidatorInput = unknown,
>(
  options: CustomOptions<Shape, Result, Preview, State, ValidatorInput>,
): CustomType<InferSchemaInput<Shape>, Preview, Result> {
  const { schema, validate, transform, validator } = options;
  if (!isHashbrownType(schema) || customization(schema))
    throw new TypeError('Supply a Skillet schema without another custom root.');
  if (
    options.stream &&
    (options.preview || !isStringType(schema) || !isStreaming(schema))
  )
    throw new TypeError(
      'A stream requires a streaming string without a separate preview.',
    );
  if (validator && (validate || transform))
    throw new TypeError('Choose either validator or validate and transform.');
  if (
    validator &&
    (validator['~standard']?.version !== 1 ||
      typeof validator['~standard'].validate !== 'function')
  )
    throw new TypeError('Expected a Standard Schema V1 validator.');
  const restore =
    options.restore ??
    (validate || transform || validator ? 'manual' : 'automatic');
  const wrapped = Object.create(schema, {
    '~custom': { value: Object.freeze({ restore }) },
  });
  customizations.set(wrapped, { ...options, restore } as RuntimeOptions);
  return wrapped;
}

/**
 * Optional Standard Schema check for a Skillet root. It receives finalized children.
 * @public
 */
export type ValidatorFor<Schema, Result, Input = unknown> =
  Schema extends CustomType<unknown, unknown, unknown>
    ? never
    : Schema extends HashbrownType
      ? StandardSchemaV1<Input, Result> &
          ([Infer<Schema>] extends [Input] ? unknown : never)
      : never;
