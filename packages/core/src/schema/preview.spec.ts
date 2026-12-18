import { create, push } from '@cacheplane/json-stream';
import { s } from '../schema';
import { createPreview } from './preview';
import { restoreValue } from './parse-async';

test('a streaming processor receives each decoded suffix once and flushes only on close', () => {
  const updates: string[] = [];
  const finish = jest.fn((state: string) => state + '!');
  const validate = jest.fn();
  const schema = s.custom({
    schema: s.streaming.string('Words'),
    stream: {
      initial: () => '',
      update(state, { delta }) {
        updates.push(delta);
        return state + delta;
      },
      preview: (text) => ({ text }),
      finish,
    },
    validate,
  });
  const preview = createPreview(schema);
  const first = push(create(), '"Plan a rev');
  const second = push(first, 'iew today');

  const before = preview(first);
  const same = preview(first);
  const next = preview(second);
  const closed = preview(push(second, '"'));

  expect(before).toEqual({ text: 'Plan a rev' });
  expect(same).toBe(before);
  expect(next).toEqual({ text: 'Plan a review today' });
  expect(closed).toEqual({ text: 'Plan a review today!' });
  expect(updates).toEqual(['Plan a rev', 'iew today']);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(validate).not.toHaveBeenCalled();
});

test('all JSON and Unicode split points produce the same preview', () => {
  const input = '"a\\n\\uD83D\\uDE00\\t\\"hello"';
  const text = JSON.parse(input);
  for (let index = 0; index <= input.length; index++) {
    const deltas: string[] = [];
    const schema = s.custom({
      schema: s.streaming.string('Words'),
      stream: {
        initial: () => '',
        update: (previous, { delta }) => {
          deltas.push(delta);
          return previous + delta;
        },
        preview: (state) => state,
      },
    });
    const preview = createPreview(schema);

    const part = push(create(), input.slice(0, index));
    preview(part);
    const all = preview(push(part, input.slice(index)));

    expect(all).toBe(text);
    expect(deltas.join('')).toBe(text);
    expect(deltas.some((d) => /[\uD800-\uDBFF]$/.test(d))).toBe(false);
  }
});

test('shared custom schemas isolate array siblings, independent attempts and replacement snapshots', () => {
  const schema = s.streaming.array(
    'Words',
    s.custom({
      schema: s.streaming.string('Word'),
      stream: {
        initial: () => '',
        update: (state, { delta }) => state + delta,
        preview: (value) => ({ value }),
      },
    }),
  );
  const project = createPreview(schema);
  const other = createPreview(schema);
  const first = push(create(), '["alpha","b');

  const before = project(first);
  const after = project(push(first, 'eta"]'));
  const replaced = project(push(create(), '["other","new"]'));

  expect(before).toEqual([{ value: 'alpha' }, { value: 'b' }]);
  expect(after).toEqual([{ value: 'alpha' }, { value: 'beta' }]);
  expect(after?.[0]).toBe(before?.[0]);
  expect(replaced).toEqual([{ value: 'other' }, { value: 'new' }]);
  expect(other(first)?.[0]).not.toBe(before?.[0]);
});

test('a late closed discriminator changes the provisional preview without validating', () => {
  const a = s.streaming.object('Order', {
    id: s.custom({
      schema: s.streaming.string('ID'),
      preview: (text) => 'order-' + text,
    }),
    kind: s.literal('order'),
  });
  const b = s.streaming.object('Customer', {
    id: s.custom({
      schema: s.streaming.string('ID'),
      preview: (text) => 'customer-' + text,
    }),
    kind: s.literal('customer'),
  });
  const project = createPreview(s.anyOf([a, b]));
  const first = push(create(), '{"id":"42","kind":"customer');

  const provisional = project(first);
  const selected = project(push(first, '"}'));

  expect(provisional?.id).toBe('order-42');
  expect(selected?.id).toBe('customer-42');
});

test('manual children block automatic replay before any sibling runs', async () => {
  const check = jest.fn();
  const schema = s.custom({
    schema: s.object('Saved', {
      id: s.custom({
        schema: s.string('ID'),
        validate: check,
        restore: 'automatic',
      }),
      note: s.custom({
        schema: s.string('Note'),
        transform: (value) => value.trim(),
      }),
    }),
    restore: 'automatic',
  });

  const result = await restoreValue(schema, { id: 'HB-123', note: ' note ' });

  expect(result).toBeUndefined();
  expect(check).not.toHaveBeenCalled();
});

test('restore uses only a known discriminator and defers ambiguous manual alternatives', async () => {
  const first = s.object('First', {
    kind: s.literal('first'),
    at: s.dateTime('Start'),
  });
  const second = s.object('Second', {
    kind: s.literal('second'),
    at: s.custom({
      schema: s.string('Timestamp'),
      transform: (value) => value.trim(),
    }),
  });
  const json = { kind: 'first', at: '2026-12-17T17:00:00Z' };

  const result = await restoreValue(s.anyOf([first, second]), json);
  const ambiguous = await restoreValue(
    s.anyOf([first, s.custom({ schema: first, validate: jest.fn() })]),
    json,
  );

  expect(result).toEqual({
    success: true,
    value: { kind: 'first', at: new Date(json.at) },
  });
  expect(ambiguous).toBeUndefined();
});

test('asynchronous previews fail before publishing a Promise', () => {
  const schema = s.custom({
    schema: s.streaming.string('Title'),
    preview: async (text) => text.toUpperCase(),
  });
  const preview = createPreview(schema);

  expect(() => preview(push(create(), '"Hi'))).toThrow('synchronous');
});

test('an ordinary object publishes its streaming fields as soon as the required fields resolve', () => {
  const project = createPreview(
    s.object('Plan', {
      count: s.number('Count'),
      title: s.streaming.string('Title'),
      steps: s.streaming.array('Steps', s.string('Step')),
    }),
  );
  const partial = push(create(), '{"count":2,"title":"Des');

  const preview = project(partial);

  expect(preview).toEqual({ count: 2, title: 'Des', steps: [] });
});

test('an ordinary object allows a streaming custom field and rejects unexpected keys', () => {
  const project = createPreview(
    s.object('Plan', {
      count: s.number('Count'),
      title: s.custom({
        schema: s.streaming.string('Title'),
        preview: (value) => value.toUpperCase(),
      }),
    }),
  );
  const partial = push(create(), '{"count":2,"title":"Des');

  const preview = project(partial);

  expect(preview).toEqual({ count: 2, title: 'DES' });
  expect(project(push(partial, '","extra":1}'))).toBeUndefined();
  expect(project(push(create(), '{"title":"Des'))).toBeUndefined();
});
