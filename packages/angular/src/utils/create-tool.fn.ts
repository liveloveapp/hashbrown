/* eslint-disable @typescript-eslint/no-explicit-any */
import { Chat, s, ɵstructuredSchema } from '@hashbrownai/core';
import { Injector, runInInjectionContext, untracked } from '@angular/core';

/**
 * Creates a tool with a Skillet schema. The handler receives finalized fields
 * or the output of an explicit validator. Recorded calls keep the original JSON.
 *
 * @public
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 * @param Name - The name of the tool.
 * @param Schema - The schema of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function createTool<
  const Name extends string,
  Schema extends s.HashbrownType,
  Result,
  HandlerArgs = s.Infer<Schema>,
  ValidatorInput = unknown,
>(input: {
  name: Name;
  description: string;
  schema: Schema;
  /** Validate finalized Skillet arguments before invoking the handler. */
  validator?: s.ValidatorFor<Schema, HandlerArgs, ValidatorInput>;
  handler: (
    input: NoInfer<HandlerArgs>,
    abortSignal: AbortSignal,
  ) => Promise<Result>;
}): Chat.Tool<Name, s.InferSchemaInput<Schema>, Result, HandlerArgs>;

/**
 * Creates a tool from a Standard JSON Schema. When the schema also implements
 * Standard Schema, the handler receives its validated output.
 *
 * @public
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 * @param Name - The name of the tool.
 * @param Schema - The schema of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function createTool<
  const Name extends string,
  Schema extends s.StandardJSONSchemaV1,
  Result,
>(input: {
  name: Name;
  description: string;
  /** A library schema already determines how to validate its input. */
  validator?: never;
  schema: Schema;
  handler: (
    input: s.InferToolInput<Schema>,
    abortSignal: AbortSignal,
  ) => Promise<Result>;
}): Chat.Tool<
  Name,
  s.InferSchemaInput<Schema>,
  Result,
  s.InferToolInput<Schema>
>;

/**
 * Creates a tool with a raw JSON schema. Validate its arguments in the handler.
 *
 * @public
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 * @param Name - The name of the tool.
 * @param Schema - The schema of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function createTool<
  const Name extends string,
  Result,
  Schema extends object = object,
>(input: {
  name: Name;
  description: string;
  schema: Schema & { readonly '~standard'?: never; readonly '~schema'?: never };
  validator?: never;
  handler: (input: any, abortSignal: AbortSignal) => Promise<Result>;
}): Chat.Tool<Name, any, Result>;

/**
 * Creates a tool without a schema.
 *
 * @public
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `handler`: The handler of the tool
 * @param Name - The name of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function createTool<const Name extends string, Result>(input: {
  name: Name;
  description: string;
  /** No arguments are expected for this overload. */
  schema?: never;
  validator?: never;
  handler: (abortSignal: AbortSignal) => Promise<Result>;
}): Chat.Tool<Name, void, Result>;

/**
 * @public
 */
export function createTool(
  input:
    | {
        name: string;
        description: string;
        schema: object;
        validator?: s.StandardSchemaV1;
        handler: (a: unknown, s: AbortSignal) => Promise<unknown>;
      }
    | {
        name: string;
        description: string;
        handler: (s: AbortSignal) => Promise<unknown>;
      },
): unknown {
  if ('schema' in input) {
    const { name, description, schema, handler, validator } = input;
    return {
      name,
      description,
      schema: validator
        ? ɵstructuredSchema(schema as s.HashbrownType, validator)
        : schema,
      handler,
    };
  } else {
    const { name, description, handler } = input;
    return {
      name,
      description,
      schema: s.object('Empty Object', {}),
      handler: (_: void, abortSignal: AbortSignal) => handler(abortSignal),
    };
  }
}

export function bindToolToInjector<
  T extends Chat.Tool<string, unknown, unknown>,
>(tool: T, injector: Injector): T {
  return {
    ...tool,
    handler: (args: unknown, abortSignal: AbortSignal) =>
      untracked(() =>
        runInInjectionContext(injector, () => tool.handler(args, abortSignal)),
      ),
  };
}
