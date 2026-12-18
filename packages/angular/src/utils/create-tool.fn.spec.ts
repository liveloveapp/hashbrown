import { expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import { Chat, s } from '@hashbrownai/core';
import { createTool } from './create-tool.fn';

test('infers JSON for tool calls and transformed handler parameters for both schema families', async () => {
  const start = '2026-12-17T09:00:00Z';
  const schema = z.strictObject({
    start: z.string().transform((value) => new Date(value)),
  });
  const tool = createTool({
    name: 'check',
    description: 'Check',
    schema,
    handler: async ({ start }) => start.toISOString(),
  });
  const nested = createTool({
    name: 'nested',
    description: 'Check',
    schema: s.object('Time', { start: s.dateTime('Start') }),
    handler: async ({ start }) => start.toISOString(),
  });

  type Call = Chat.ToolCall<typeof tool | typeof nested>;

  expectTypeOf<Parameters<typeof tool.handler>[0]>().toEqualTypeOf<{
    start: Date;
  }>();
  expect(s.isHashbrownType(nested.schema)).toBe(true);
  expectTypeOf<Parameters<typeof nested.handler>[0]>().toEqualTypeOf<{
    start: Date;
  }>();
  expectTypeOf<Extract<Call, { status: 'done' }>['args']>().toEqualTypeOf<{
    start: string;
  }>();
  expectTypeOf<Extract<Call, { status: 'pending' }>['args']>().toEqualTypeOf<{
    start?: string;
  } | null>();
  expect(
    await tool.handler(
      { start: new Date(start) },
      new AbortController().signal,
    ),
  ).toEqual(new Date(start).toISOString());
});

test('composes an explicit validator with the Skillet shape before execution', async () => {
  const schema = s.object('Order', { code: s.string('Code') });
  const validator = z.strictObject({
    code: z.string().transform((value) => value.length),
  });
  const tool = createTool({
    name: 'lookup',
    description: 'Lookup',
    schema,
    validator,
    handler: async ({ code }) => code.toFixed(),
  });
  if (!s.isHashbrownType(tool.schema))
    throw new Error('Expected a Skillet schema');

  const parsed = await s.parseAsync(tool.schema, { code: 'abc' });

  expectTypeOf<Parameters<typeof tool.handler>[0]>().toEqualTypeOf<{
    code: number;
  }>();
  expect(parsed).toEqual({ success: true, value: { code: 3 } });
});

test('accepts inline raw JSON Schema definitions', () => {
  const tool = createTool({
    name: 'lookup',
    description: 'Look up a code',
    schema: { type: 'object', properties: {} },
    handler: async () => true,
  });

  expect(tool.schema).toEqual({ type: 'object', properties: {} });
});

test('a converter without validation supplies input types to the handler', () => {
  const schema: s.StandardJSONSchemaV1<{ code: string }, number> = {
    '~standard': {
      version: 1,
      vendor: 'test',
      jsonSchema: {
        input: () => ({ type: 'object' }),
        output: () => ({ type: 'number' }),
      },
    },
  };

  const tool = createTool({
    name: 'convert',
    description: 'Check',
    schema,
    handler: async ({ code }) => code.toUpperCase(),
  });

  expect(tool.schema).toBe(schema);
  expectTypeOf<Parameters<typeof tool.handler>[0]>().toEqualTypeOf<{
    code: string;
  }>();
});

test('a library schema cannot silently fall back to raw arguments', () => {
  const schema = z.strictObject({
    code: z.string().transform((code) => code.length),
  });
  const options = {
    name: 'convert',
    description: 'Check',
    schema,
    handler: async (args: { code: string }) => args.code,
  };

  const invalid = { ...options, validator: schema, handler: async () => true };

  // @ts-expect-error The handler receives a number after the transform.
  createTool(options);
  // @ts-expect-error A direct library schema already supplies validation.
  expect(() => createTool(invalid)).toThrow(/Skillet schema/);
});
