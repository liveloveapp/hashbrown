import { create, push } from '@cacheplane/json-stream';
import { s } from '../schema';
import { createPreview } from './preview';
import { createAnswer } from './answer';
import { z } from 'zod';

/** Two tags deliberately share a prefix. Both objects can preview before the tag. */
function variants() {
  const short = s.streaming.object('Book', {
    value: s.streaming.string('Title'),
    kind: s.literal('book'),
  });
  const long = s.streaming.object('Booking', {
    value: s.streaming.string('Time'),
    kind: s.literal('booking'),
  });
  return [short, long] as const;
}

test('U01 the wire parser selects a complete tag even if another streaming object can match', () => {
  const schema = s.anyOf(variants());
  const tree = push(create(), '{"kind":"booking","value":"noon');

  const { result } = s.fromJsonAst(schema, tree);

  expect(result).toEqual({
    state: 'match',
    value: { kind: 'booking', value: 'noon' },
  });
});

test('U02 the wire parser never accepts a closed unknown tag as a partial match', () => {
  const schema = s.anyOf(variants());

  const { result } = s.fromJsonAst(
    schema,
    push(create(), '{"kind":"unknown","value":"x"}'),
  );

  expect(result.state).toBe('no-match');
});

test('U02 nested tagged validation failures identify the selected branch and the original field', async () => {
  const schema = s.array(
    'Requests',
    s.anyOf([
      s.object('Book', { kind: s.literal('book'), value: s.string('Title') }),
      s.object('Booking', {
        kind: s.literal('booking'),
        value: s.dateTime('Start'),
      }),
    ]),
  );

  const invalid = await s.parseAsync(schema, [
    { kind: 'booking', value: 'noon' },
  ]);
  const malformed = await s.parseAsync(schema, [
    { kind: 'booking', value: 12 },
  ]);

  for (const result of [invalid, malformed])
    expect(result).toMatchObject({
      success: false,
      issues: [{ branches: [1], path: [0, 'value'] }],
    });
});

test('U02 duplicate tags and catch-all alternatives fall back to the first viable preview', async () => {
  const [book, booking] = variants();
  const fallback = s.streaming.object('Other', {
    kind: s.string('Kind'),
    value: s.streaming.string('Other'),
  });
  const schema = s.anyOf([book, book, booking, fallback]);
  const json = { value: 'noon', kind: 'booking' };

  const preview = createPreview(schema)(push(create(), JSON.stringify(json)));
  const parsed = await s.parseAsync(schema, json);
  const other = await s.parseAsync(schema, { ...json, kind: 'other' });

  expect(preview).toEqual(json);
  expect(parsed).toEqual({ success: true, value: json });
  expect(other.success).toBe(true);
});

test('U03 a rejected custom node cannot change the JSON used by later branches', async () => {
  const data = s.object('Data', { value: s.string('Text') });
  const accept = s.custom({ schema: data, transform: ({ value }) => value });
  const reject = s.custom({
    schema: s.node(data),
    validate: (node, ctx) => {
      Object.assign(node.partialValue as object, { value: 'changed' });
      ctx.addIssue({ message: 'Try another branch' });
    },
  });
  const json = { value: 'original' };

  const result = await s.parseAsync(s.anyOf([reject, accept]), json);

  expect(result).toEqual({ success: true, value: 'original' });
  expect(json.value).toBe('original');
});

test('U04 nested alternatives preserve the outer and inner issue indexes', async () => {
  const rejected = s.custom({
    schema: s.string('ID'),
    validate: (_, ctx) => ctx.addIssue({ message: 'Rejected' }),
  });
  const schema = s.anyOf([
    s.object('A', { kind: s.literal('a') }),
    s.object('B', { kind: s.literal('b'), id: s.anyOf([rejected, rejected]) }),
  ]);

  const result = await s.parseAsync(schema, { id: 'text', kind: 'b' });

  expect(result).toEqual({
    success: false,
    issues: [
      { path: ['id'], branches: [1, 0], message: 'Rejected' },
      { path: ['id'], branches: [1, 1], message: 'Rejected' },
    ],
  });
});

test('U05 a decoded late tag switches custom node previews only after its closing quote', async () => {
  const [book, booking] = variants();
  const unused = jest.fn();
  const first = s.custom({
    schema: s.node(book),
    preview: () => 'book',
    validate: unused,
  });
  const second = s.custom({
    schema: s.node(booking),
    preview: () => 'booking',
    transform: () => 42,
  });
  const schema = s.anyOf([first, second]);
  const answer = createAnswer(schema);
  const raw = '{"value":"noon","kind":"book\\u0069ng"}';
  let tree = create();

  for (const chunk of raw) {
    tree = push(tree, chunk);
    answer.update(tree);
    if (chunk === 'g') expect(answer.current.preview).toBe('book');
    expect(answer.current.result).toBeUndefined();
  }

  expect(answer.current.preview).toBe('booking');
  await answer.complete(tree);
  expect(answer.current).toMatchObject({
    preview: 'booking',
    json: { kind: 'booking', value: 'noon' },
    result: 42,
  });
  expect(unused).not.toHaveBeenCalled();
});

test('U07 a direct Zod union owns its transforms and exposes only JSON while streaming', async () => {
  const shape = z.union([
    z.strictObject({ kind: z.literal('book'), value: z.string() }),
    z.strictObject({
      kind: z.literal('booking'),
      value: z.string().transform((value) => new Date(value)),
    }),
  ]);
  const answer = createAnswer(shape);
  const json = { kind: 'booking', value: '2026-12-18T12:00:00Z' };
  const tree = push(create(), JSON.stringify(json));

  answer.update(tree);
  expect(answer.current.result).toBeUndefined();
  await answer.complete(tree);

  expect(answer.current.json).toEqual(json);
  expect(answer.current.result).toEqual({
    ...json,
    value: new Date(json.value),
  });
});

test('U02 a changed tag cannot leave a stale preview when the new branch is not ready', () => {
  const [book] = variants();
  const booking = s.object('Booking', {
    kind: s.literal('booking'),
    value: s.string('Time'),
  });
  const answer = createAnswer(s.anyOf([book, booking]));
  const before = push(create(), '{"value":"first","kind":"book"}');
  answer.update(before);
  expect(answer.current.preview?.kind).toBe('book');

  answer.update(push(create(), '{"kind":"booking","value":"new'));

  expect(answer.current.preview).toBeUndefined();
});

test('U05 replacing a tag resets a reused string processor before appending new chunks', () => {
  const initial = jest.fn(() => '');
  const id = s.custom({
    schema: s.streaming.string('ID'),
    stream: {
      initial,
      update: (state, { delta }) => state + delta,
      preview: (value) => value,
    },
  });
  const schema = s.anyOf(
    ['book', 'booking'].map((kind) =>
      s.streaming.object(kind, { kind: s.literal(kind), id }),
    ),
  );
  const project = createPreview(schema);
  const first = project(push(create(), '{"kind":"book","id":"42'));

  const other = project(push(create(), '{"kind":"booking","id":"421'));
  const again = project(push(create(), '{"kind":"book","id":"4210'));

  expect([first?.id, other?.id, again?.id]).toEqual(['42', '421', '4210']);
  expect(initial).toHaveBeenCalledTimes(3);
});
