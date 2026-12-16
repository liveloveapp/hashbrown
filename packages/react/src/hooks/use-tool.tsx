/* eslint no-redeclare: off */
/* eslint-disable react-hooks/exhaustive-deps -- useTool accepts the caller’s dependency list. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Chat, s, ɵstructuredSchema } from '@hashbrownai/core';
import { type DependencyList, useMemo } from 'react';

/**
 * @public
 */
export interface ToolOptionsWithInput<
  Name extends string,
  Schema extends s.HashbrownType,
  Result,
  HandlerArgs = s.Infer<Schema>,
  ValidatorInput = unknown,
> {
  /**
   * The name of the tool.
   */
  name: Name;

  /**
   * The description of the tool. This helps the LLM understand its purpose.
   */
  description: string;

  /**
   * The schema that describes the input for the tool.
   */
  schema: Schema;
  /** Validate finalized Skillet arguments before invoking the handler. */
  validator?: s.ValidatorFor<Schema, HandlerArgs, ValidatorInput>;

  /**
   * The handler of the tool. This is what the LLM agent will call
   * to execute the tool, passing in an input that adheres to the schema.
   */
  handler: (
    input: NoInfer<HandlerArgs>,
    abortSignal: AbortSignal,
  ) => Promise<Result>;

  /**
   * Dependencies that should trigger tool recreation.
   * The hook memoizes the schema, validator and handler with these dependencies,
   * so you can safely pass anonymous functions.
   */
  deps: DependencyList;
}

/**
 * @public
 */
export interface ToolOptionsWithStandardSchema<
  Name extends string,
  Schema extends s.StandardJSONSchemaV1,
  Result,
> {
  /**
   * The name of the tool.
   */
  name: Name;

  /**
   * The description of the tool. This helps the LLM understand its purpose.
   */
  description: string;

  /**
   * The schema that describes the input for the tool.
   */
  /** A library schema already determines how to validate its input. */
  validator?: never;
  schema: Schema;

  /**
   * The handler of the tool. This is what the LLM agent will call
   * to execute the tool, passing in an input that adheres to the schema.
   */
  handler: (
    input: s.InferToolInput<Schema>,
    abortSignal: AbortSignal,
  ) => Promise<Result>;

  /**
   * Dependencies that should trigger tool recreation.
   * The hook memoizes the schema, validator and handler with these dependencies,
   * so you can safely pass anonymous functions.
   */
  deps: DependencyList;
}

/**
 * @public
 */
export interface ToolOptionsWithUnknownSchema<
  Name extends string,
  Result,
  Schema extends object = object,
> {
  /**
   * The name of the tool.
   */
  name: Name;

  /**
   * The description of the tool. This helps the LLM understand its purpose.
   */
  description: string;

  /**
   * The unknown schema that describes the input for the tool.
   */
  schema: Schema & { readonly '~standard'?: never; readonly '~schema'?: never };
  validator?: never;

  /**
   * The handler of the tool. This is what the LLM agent will call
   * to execute the tool, passing in an input that adheres to the schema.
   */
  handler: (input: any, abortSignal: AbortSignal) => Promise<Result>;

  /**
   * Dependencies that should trigger tool recreation.
   * The hook memoizes the schema, validator and handler with these dependencies,
   * so you can safely pass anonymous functions.
   */
  deps: DependencyList;
}

/**
 * @public
 */
export interface ToolOptionsWithoutInput<Name extends string, Result> {
  /**
   * The name of the tool.
   */
  name: Name;

  /**
   * The description of the tool. This helps the LLM understand its purpose.
   */
  description: string;

  /** No arguments are expected for this overload. */
  schema?: never;
  validator?: never;
  /**
   * The handler of the tool. This is what the LLM agent will call
   * to execute the tool.
   */
  handler: (abortSignal: AbortSignal) => Promise<Result>;

  /**
   * Dependencies that should trigger tool recreation.
   * The hook memoizes the schema, validator and handler with these dependencies,
   * so you can safely pass anonymous functions.
   */
  deps: DependencyList;
}

/**
 * @public
 */
export type ToolOptions<
  Name extends string,
  Schema extends s.HashbrownType = s.HashbrownType,
  Result = unknown,
  HandlerArgs = s.Infer<Schema>,
  ValidatorInput = unknown,
> =
  | ToolOptionsWithInput<Name, Schema, Result, HandlerArgs, ValidatorInput>
  | ToolOptionsWithStandardSchema<Name, s.StandardJSONSchemaV1, Result>
  | ToolOptionsWithUnknownSchema<Name, Result>
  | ToolOptionsWithoutInput<Name, Result>;

/**
 * Creates a tool with a Skillet schema. The handler receives finalized fields
 * or the output of an explicit validator. Recorded calls keep the original JSON.
 *
 * @public
 * @typeParam Name - The name of the tool.
 * @typeParam Schema - The schema of the tool.
 * @typeParam Result - The result of the tool.
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 * @param deps - Dependencies that should trigger tool recreation.
 *               The hook memoizes the schema, validator and handler with these dependencies,
 *               so you can safely pass anonymous functions.
 * @param Name - The name of the tool.
 * @param Schema - The schema of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function useTool<
  const Name extends string,
  Schema extends s.HashbrownType,
  Result,
  HandlerArgs = s.Infer<Schema>,
  ValidatorInput = unknown,
>(
  input: ToolOptionsWithInput<
    Name,
    Schema,
    Result,
    HandlerArgs,
    ValidatorInput
  >,
): Chat.Tool<Name, s.InferSchemaInput<Schema>, Result, HandlerArgs>;

/**
 * Creates a tool from a Standard JSON Schema. When the schema also implements
 * Standard Schema, the handler receives its validated output.
 *
 * @public
 * @typeParam Name - The name of the tool.
 * @typeParam Schema - The schema of the tool.
 * @typeParam Result - The result of the tool.
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 */
export function useTool<
  const Name extends string,
  Schema extends s.StandardJSONSchemaV1,
  Result,
>(
  input: ToolOptionsWithStandardSchema<Name, Schema, Result>,
): Chat.Tool<
  Name,
  s.InferSchemaInput<Schema>,
  Result,
  s.InferToolInput<Schema>
>;

/**
 * Creates a tool with a raw JSON schema. Validate its arguments in the handler.
 *
 * @public
 * @typeParam Name - The name of the tool.
 * @typeParam Result - The result of the tool.
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 */
export function useTool<
  const Name extends string,
  Result,
  Schema extends object = object,
>(
  input: ToolOptionsWithUnknownSchema<Name, Result, Schema>,
): Chat.Tool<Name, any, Result>;

/**
 * Creates a tool.
 *
 * @public
 * @typeParam Name - The name of the tool.
 * @typeParam Result - The result of the tool.
 * @param input - The input for the tool containing:
 *   - `name`: The name of the tool
 *   - `description`: The description of the tool
 *   - `schema`: The schema of the tool
 *   - `handler`: The handler of the tool
 * @param deps - Dependencies that should trigger tool recreation.
 *               The hook memoizes the schema, validator and handler with these dependencies,
 *               so you can safely pass anonymous functions.
 * @param Name - The name of the tool.
 * @param Schema - The schema of the tool.
 * @param Result - The result of the tool.
 * @returns The tool.
 */
export function useTool<const Name extends string, Result>(
  input: ToolOptionsWithoutInput<Name, Result>,
): Chat.Tool<Name, void, Result>;

/**
 * @public
 */
export function useTool<const Name extends string, Result>(
  input:
    | (Omit<
        ToolOptionsWithUnknownSchema<Name, Result>,
        'schema' | 'validator'
      > & { schema: object; validator?: s.StandardSchemaV1 })
    | ToolOptionsWithoutInput<Name, Result>,
): Chat.Tool<Name, any, Result> {
  const { name, description, deps } = input;

  // The configured schema and handler must always come from the same render.
  const binding = useMemo(() => {
    if (input.schema === undefined) {
      return {
        schema: s.object('Empty schema', {}),
        handler: (_: void, signal: AbortSignal) => input.handler(signal),
      };
    }
    return {
      schema: input.validator
        ? ɵstructuredSchema(input.schema as s.HashbrownType, input.validator)
        : input.schema,
      handler: input.handler,
    };
  }, deps);

  return useMemo(
    () => ({ name, description, ...binding }),
    [name, description, binding],
  );
}
