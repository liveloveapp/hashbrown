import { create, push } from '@cacheplane/json-stream';
import { z } from 'zod';
import { s } from '../schema';
import { PRIMITIVE_WRAPPER_FIELD_NAME } from './constants';
import { createAnswer } from './answer';

test('closing JSON leaves the result idle until successful completion, then retains the wire value', async () => {
  const check = jest.fn((text: string) => new Date(text));
  const schema = z.strictObject({ start: z.string().transform(check) });
  const answer = createAnswer(schema);
  const text = '2026-12-17T17:00:00Z';
  const tree = push(create(), JSON.stringify({ start: text }));

  answer.update(tree);
  expect(answer.current.preview).toEqual({ start: text });
  expect(answer.current.json).toBeUndefined();
  expect(check).not.toHaveBeenCalled();
  const pending = answer.complete(tree);
  expect(answer.current.validation.status).toBe('validating');
  expect(answer.current.json).toEqual({ start: text });
  await pending;
  await answer.complete(tree);

  expect(check).toHaveBeenCalledTimes(1);
  expect(answer.current.result?.start.toISOString()).toBe(
    text.replace('Z', '.000Z'),
  );
  expect(answer.current.json).toEqual({ start: text });
  expect(answer.current.validation.status).toBe('valid');
});

test('winning previews switch independently for sibling occurrences of a shared union', async () => {
  const option = (prefix: string) =>
    s.custom({
      schema: s.streaming.string('ID'),
      preview: (value) => prefix + ':' + value,
      validate(value, ctx) {
        if (!value.startsWith(prefix))
          ctx.addIssue({ message: 'wrong prefix' });
      },
      transform: (value) => Number(value.slice(1)),
    });
  const schema = s.streaming.array('IDs', s.anyOf([option('A'), option('B')]));
  const answer = createAnswer(schema);
  const tree = push(create(), '["B2","A1"]');

  answer.update(tree);
  expect(answer.current.preview).toEqual(['A:B2', 'A:A1']);
  await answer.complete(tree);

  expect(answer.current.preview).toEqual(['B:B2', 'A:A1']);
  expect(answer.current.result).toEqual([2, 1]);
  expect(answer.current.json).toEqual(['B2', 'A1']);
});

test('a rejected union keeps its preview and JSON and reports issues by branch', async () => {
  const reject = s.custom({
    schema: s.string('Name'),
    validate: (_, ctx) => ctx.addIssue({ message: 'No' }),
  });
  const answer = createAnswer(s.anyOf([reject, reject]));

  await answer.complete(push(create(), '{"__wrappedPrimitive":"secret"}'));

  expect(answer.current).toMatchObject({
    json: 'secret',
    preview: 'secret',
    result: undefined,
    validation: {
      status: 'invalid',
      issues: [{ branches: [0] }, { branches: [1] }],
    },
  });
});

test('truncated, malformed and wrong-shaped streams cannot trigger validation', async () => {
  const validate = jest.fn();
  const schema = s.custom({
    schema: s.streaming.object('Title', { title: s.streaming.string('Title') }),
    validate,
  });
  for (const input of [
    '{"title":"a',
    '{"title":"a"} extra',
    '{}',
    '{"title":"a","extra":1}',
  ]) {
    const answer = createAnswer(schema);
    answer.update(push(create(), '{"title":"a'));

    await answer.complete(push(create(), input));

    expect(answer.current.preview).toEqual({ title: 'a' });
    expect(answer.current.json).toBeUndefined();
    expect(answer.current.validation.status).toBe('idle');
  }
  expect(validate).not.toHaveBeenCalled();
});

test('cancellation ignores late validation even when a validator ignores its signal', async () => {
  let resume!: () => void;
  const deferred = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const answer = createAnswer(
    s.custom({ schema: s.string('Title'), validate: () => deferred }),
  );
  const tree = push(create(), '"Hello"');

  const pending = answer.complete(tree);
  answer.cancel();
  resume();
  await pending;

  expect(answer.current).toMatchObject({
    json: 'Hello',
    preview: 'Hello',
    result: undefined,
    validation: { status: 'idle' },
  });
});

test('a failed projection cannot later be accepted', async () => {
  const validate = jest.fn();
  const schema = s.custom({
    schema: s.streaming.string('Title'),
    validate,
    preview: () => {
      throw new Error('broken projection');
    },
  });
  const answer = createAnswer(schema);
  const tree = push(create(), '"Hello"');

  expect(() => answer.update(tree)).toThrow('broken projection');
  await answer.complete(tree);

  expect(validate).not.toHaveBeenCalled();
  expect(answer.current.result).toBeUndefined();
});

test('node metadata belongs to the preview and result while JSON keeps the original field', async () => {
  const schema = s.object('Meeting', { start: s.node(s.dateTime('Start')) });
  const answer = createAnswer(schema);
  const start = '2026-12-17T09:00:00-08:00';
  const tree = push(create(), JSON.stringify({ start }));

  answer.update(tree);
  await answer.complete(tree);

  const json: { start: string } | undefined = answer.current.json;
  expect(json).toEqual({ start });
  expect(answer.current.preview?.start).toEqual({
    complete: true,
    partialValue: start,
    value: start,
  });
  expect(answer.current.result?.start).toEqual({
    complete: true,
    partialValue: start,
    value: new Date(start),
  });
});

test('a root node around a primitive unwraps provider JSON and streams custom previews', async () => {
  const schema = s.node(
    s.custom({
      schema: s.streaming.string('Title'),
      preview: (value) => value.toUpperCase(),
      transform: (value) => value.trim(),
    }),
  );
  const answer = createAnswer(schema);
  const partial = push(create(), '{"' + PRIMITIVE_WRAPPER_FIELD_NAME + '":"in');

  answer.update(partial);
  expect(answer.current.preview?.value).toBe('IN');
  await answer.complete(push(partial, 'box "}'));

  expect(answer.current.json).toBe('inbox ');
  expect(answer.current.preview?.value).toBe('INBOX ');
  expect(answer.current.result?.value).toBe('inbox');
});

test('restoring an array checks the policy of every selected branch before finalizing any item', async () => {
  const transform = jest.fn((value: string) => value.trim());
  const check = jest.fn();
  const schema = s.array(
    'Events',
    s.anyOf([
      s.object('Tag', {
        kind: s.literal('tag'),
        value: s.custom({
          schema: s.string('Tag'),
          transform,
          restore: 'automatic',
        }),
      }),
      s.object('Booking', {
        kind: s.literal('book'),
        value: s.custom({ schema: s.string('Start'), validate: check }),
      }),
    ]),
  );
  const tag = { kind: 'tag', value: ' Design ' };
  const booking = { kind: 'book', value: '2026-12-17T17:00:00Z' };
  const answer = createAnswer(schema);
  const tree = push(create(), JSON.stringify([tag, booking]));

  await answer.complete(tree, true);

  expect(answer.current.json).toEqual([tag, booking]);
  expect(answer.current.preview).toEqual([tag, booking]);
  expect(answer.current.validation.status).toBe('idle');
  expect(answer.current.result).toBeUndefined();
  expect(transform).not.toHaveBeenCalled();
  expect(check).not.toHaveBeenCalled();
  const automatic = createAnswer(schema);
  await automatic.complete(push(create(), JSON.stringify([tag])), true);
  expect(automatic.current.result).toEqual([{ kind: 'tag', value: 'Design' }]);
  expect(transform).toHaveBeenCalledTimes(1);
  expect(check).not.toHaveBeenCalled();
});
