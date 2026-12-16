import { create, push } from '@cacheplane/json-stream';
import { type } from 'arktype';
import { z } from 'zod';
import { s } from '../schema';

test('a meeting keeps the timestamp in the wire shape and returns a Date only on completion', async () => {
  const schema = s.streaming.object('Meeting', {
    startsAt: s.custom({
      schema: s.string('Start', { format: 'date-time' }),
      validator: z.iso
        .datetime({ offset: true })
        .transform((value) => new Date(value)),
    }),
    agenda: s.streaming.string('Agenda'),
  });
  const json: s.InferSchemaInput<typeof schema> = {
    startsAt: '2026-12-17T09:00:00-08:00',
    agenda: 'Design review',
  };
  const preview: s.InferPreview<typeof schema> = { agenda: 'Design' };
  const ast = push(create(), '{"agenda":"Design');

  const partial = s.fromJsonAst(schema, ast);
  const parsed = await s.parseAsync(schema, json);

  expect(partial.result).toEqual({ state: 'match', value: preview });
  expect(s.toJsonSchema(schema).properties.startsAt.format).toBe('date-time');
  expect(parsed.success).toBe(true);
  if (parsed.success) {
    const meeting: s.Infer<typeof schema> = parsed.value;
    expect(meeting.startsAt.toISOString()).toBe('2026-12-17T17:00:00.000Z');
  }
  expect(typeof json.startsAt).toBe('string');
});

test('automatic validation calls the input converter once and never converts transformed output', async () => {
  const convert = jest.fn(() => ({ type: 'string' }));
  const output = jest.fn(() => {
    throw new Error('No JSON representation');
  });
  const validate = jest.fn(async (text: unknown) => ({
    value: new Date(String(text)),
  }));
  const schema = {
    '~standard': {
      version: 1 as const,
      vendor: 'fixture',
      jsonSchema: { input: convert, output },
      validate,
    },
  };

  const first = await s.parseAsync(schema, '2026-12-17T17:00:00Z');
  const invalid = await s.parseAsync(schema, 42);

  expect(convert).toHaveBeenCalledTimes(1);
  expect(convert).toHaveBeenCalledWith({ target: 'draft-07' });
  expect(output).not.toHaveBeenCalled();
  expect(validate).toHaveBeenCalledTimes(1);
  expect(first).toEqual({
    success: true,
    value: new Date('2026-12-17T17:00:00Z'),
  });
  expect(invalid.success).toBe(false);
});

test('direct Zod and ArkType schemas validate complete inputs and return library outputs', async () => {
  const meeting = z.strictObject({
    startsAt: z.iso
      .datetime({ offset: true })
      .transform((text) => new Date(text)),
  });
  const customer = type({ '+': 'reject', name: 'string' }).narrow(
    (v, ctx) => v.name !== 'blocked' || ctx.reject('an active customer'),
  );

  const accepted = await s.parseAsync(meeting, {
    startsAt: '2026-12-17T17:00:00Z',
  });
  const rejected = await s.parseAsync(customer, { name: 'blocked' });

  expect(accepted).toEqual({
    success: true,
    value: { startsAt: new Date('2026-12-17T17:00:00Z') },
  });
  expect(rejected.success).toBe(false);
});

test('incomplete streaming input skips every callback and child issues prevent the parent transform', async () => {
  const validate = jest.fn();
  const transform = jest.fn();
  const schema = s.custom({
    schema: s.streaming.object('Team', {
      name: s.custom({ schema: s.string('Name'), validate }),
      members: s.array(
        'Members',
        s.custom({
          schema: s.object('Member', { id: s.string('ID') }),
          validator: z.object({ id: z.string().startsWith('HB-') }),
        }),
      ),
    }),
    transform,
  });

  const incomplete = await s.parseAsync(schema, { name: 'Test' });
  const invalid = await s.parseAsync(schema, {
    name: 'Test',
    members: [{ id: 'HB-1' }, { id: 'invalid' }],
  });

  expect(incomplete.success).toBe(false);
  expect(validate).toHaveBeenCalledTimes(1);
  expect(invalid).toMatchObject({
    success: false,
    issues: [{ path: ['members', 1, 'id'] }],
  });
  expect(transform).not.toHaveBeenCalled();
});

test('synchronous validation checks the shape and parent callbacks see finalized children', async () => {
  const order: string[] = [];
  const schema = s.custom({
    schema: s.object('Event', { start: s.dateTime('Start') }),
    validate: async (value, ctx) => {
      order.push(value.start.toISOString());
      if (value.start.getUTCFullYear() < 2020)
        ctx.addIssue({ message: 'Too early', path: ['start'] });
    },
    transform: (value) => value.start.getUTCFullYear(),
  });
  const json = { start: '2019-01-01T00:00:00Z' };

  schema.validate(json);
  expect(order).toEqual([]);
  const result = await s.parseAsync(schema, json);

  expect(result).toEqual({
    success: false,
    issues: [{ path: ['start'], message: 'Too early' }],
  });
  expect(order).toEqual(['2019-01-01T00:00:00.000Z']);
});

test('ordered unions isolate attempts and stop at the first successful result', async () => {
  const object = s.object('Record', { id: s.string('ID') });
  const unused = jest.fn();
  const schema = s.anyOf([
    s.custom({
      schema: object,
      validate: async (value, ctx) => {
        value.id = 'changed';
        ctx.addIssue({ message: 'try next' });
      },
    }),
    s.custom({ schema: object, transform: (value) => value.id }),
    s.custom({ schema: object, validate: unused }),
  ]);
  const json = { id: 'original' };

  const parsed = await s.parseAsync(schema, json);

  expect(parsed).toEqual({ success: true, value: 'original' });
  expect(json.id).toBe('original');
  expect(unused).not.toHaveBeenCalled();
});

test('discriminated unions validate only the matching branch and preserve original provider schema', async () => {
  const order = jest.fn();
  const customer = jest.fn();
  const schema = s.anyOf([
    s.object('Order', {
      kind: s.literal('order'),
      id: s.custom({ schema: s.string('ID'), validate: order }),
    }),
    s.object('Customer', {
      kind: s.literal('customer'),
      id: s.custom({ schema: s.string('ID'), validate: customer }),
    }),
  ]);

  const result = await s.parseAsync(schema, { id: '42', kind: 'customer' });
  const unknown = await s.parseAsync(schema, { id: '42', kind: 'other' });

  expect(result.success).toBe(true);
  expect(unknown.success).toBe(false);
  expect(order).not.toHaveBeenCalled();
  expect(customer).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(s.toJsonSchema(schema))).not.toContain('discriminator');
});

test('cancellation and application errors stop a union before fallback', async () => {
  const controller = new AbortController();
  const later = jest.fn();
  const fallback = s.custom({ schema: s.string('Fallback'), validate: later });
  const cancel = s.custom({
    schema: s.string('Cancel'),
    validate: async (_, ctx) => {
      controller.abort();
      ctx.addIssue({ message: 'cancelled' });
    },
  });
  const fail = s.custom({
    schema: s.string('Fail'),
    validate: () => {
      throw new Error('unexpected');
    },
  });

  const cancelled = s.parseAsync(s.anyOf([cancel, fallback]), 'a', {
    signal: controller.signal,
  });
  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
  await expect(s.parseAsync(s.anyOf([fail, fallback]), 'a')).rejects.toThrow(
    'unexpected',
  );

  expect(later).not.toHaveBeenCalled();
});

test('UUID checks preserve case and date-time requires a valid instant with millisecond precision', async () => {
  const id = 'FA142001-BB02-9AFE-FE01-123456789ABC';
  const invalid = [
    '2026-02-29T01:02:03Z',
    '2026-01-01T01:02:03',
    '2026-01-01T01:02:03.0001Z',
    '2026-01-01T24:00:00Z',
    '2026-01-01T00:00:00+24:00',
  ];

  const accepted = await s.parseAsync(s.uuid('Order'), id);
  const instant = await s.parseAsync(
    s.dateTime('Start'),
    '2024-02-29T00:00:01.2+02:00',
  );

  expect(accepted).toEqual({ success: true, value: id });
  expect(
    (await s.parseAsync(s.uuid('Order'), id.replace('-', ''))).success,
  ).toBe(false);
  expect(instant).toEqual({
    success: true,
    value: new Date('2024-02-28T22:00:01.200Z'),
  });
  for (const value of invalid)
    expect((await s.parseAsync(s.dateTime('Start'), value)).success).toBe(
      false,
    );
});

test('empty and falsy values are distinct from absent results', async () => {
  const schema = s.anyOf([
    s.nullish(),
    s.boolean('flag'),
    s.number('n'),
    s.string('text'),
  ]);

  for (const value of [false, 0, '', null]) {
    expect(await s.parseAsync(schema, value)).toEqual({ success: true, value });
  }
});

test('a validator accepts the completed child type and determines the result type', async () => {
  const schema = s.object('Event', { start: s.dateTime('Start') });
  const invalid = () =>
    s.custom({
      schema,
      // @ts-expect-error A parent validator receives a Date, not the JSON timestamp.
      validator: z.object({ start: z.string() }),
    });
  const year = s.custom({
    schema,
    validator: z
      .object({ start: z.date() })
      .transform(({ start }) => start.getUTCFullYear()),
  });

  const parsed = await s.parseAsync(year, { start: '2026-12-17T17:00:00Z' });

  expect(invalid).toBeDefined();
  expect(parsed.success).toBe(true);
  if (parsed.success) {
    const value: number = parsed.value;
    expect(value).toBe(2026);
  }
});

test('invalid JSON values fail before any sibling callbacks run', async () => {
  const check = jest.fn();
  const schema = s.object('Team', {
    name: s.custom({ schema: s.string('Name'), validate: check }),
    score: s.number('Score'),
  });

  for (const score of [NaN, Infinity, -Infinity]) {
    const result = await s.parseAsync(schema, { name: 'test', score });
    expect(result).toMatchObject({
      success: false,
      issues: [{ path: ['score'] }],
    });
  }
  expect((await s.parseAsync(s.object('Empty', {}), new Date())).success).toBe(
    false,
  );
  expect(check).not.toHaveBeenCalled();
});

test('shape-only chat, tool and component paths cannot silently skip custom validation', () => {
  const schema = s.object('Meeting', {
    times: s.array('Times', s.anyOf([s.nullish(), s.dateTime('Start')])),
  });

  expect(() => s.normalizeSchemaInput(schema)).toThrow('parseAsync');
  expect(() => s.normalizeSchemaOutput(schema)).toThrow('parseAsync');
  expect(s.toJsonSchema(schema).properties.times.type).toBe('array');
});

test('direct Standard Schema previews retain input types while results infer transformed outputs', async () => {
  const schema = z.strictObject({
    start: z.string().transform((text) => new Date(text)),
  });
  const preview: s.InferPreview<typeof schema> = {
    start: '2026-12-17T17:00:00Z',
  };

  const actual = await s.parseAsync(schema, preview);

  expect(actual.success && actual.value.start.toISOString()).toBe(
    '2026-12-17T17:00:00.000Z',
  );
});

test('incompatible custom options throw for untyped JavaScript callers', () => {
  const schema = s.string('Name');
  const stream = { initial: () => '', update: () => '', preview: () => '' };

  expect(() =>
    // @ts-expect-error Cannot supply a validator alongside callbacks.
    s.custom({ schema, validator: z.string(), validate: () => undefined }),
  ).toThrow('either validator');
  // @ts-expect-error Incremental processors require a streaming string.
  expect(() => s.custom({ schema, stream })).toThrow('streaming string');
  // @ts-expect-error A custom root cannot be wrapped again.
  expect(() => s.custom({ schema: s.dateTime('Time') })).toThrow('custom root');
});
