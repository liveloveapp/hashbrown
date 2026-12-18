import { renderHook } from '@testing-library/react';
import { s } from '@hashbrownai/core';
import { useJsonParser } from './use-json-parser';

test('useJsonParser parses growing json strings', () => {
  const schema = s.streaming.string('text');

  const { result, rerender } = renderHook(
    ({ json }) => useJsonParser(json, schema),
    {
      initialProps: { json: '"he' },
    },
  );

  expect(result.current.value).toBe('he');
  expect(result.current.parserState.complete).toBe(false);

  rerender({ json: '"hello"' });

  expect(result.current.value).toBe('hello');
  expect(result.current.parserState.complete).toBe(true);
});

test('useJsonParser resets when json changes are not prefix updates', () => {
  const schema = s.streaming.string('text');

  const { result, rerender } = renderHook(
    ({ json }) => useJsonParser(json, schema),
    {
      initialProps: { json: '"he' },
    },
  );

  expect(result.current.value).toBe('he');

  rerender({ json: '"yo"' });

  expect(result.current.value).toBe('yo');
  expect(result.current.parserState.complete).toBe(true);
});

test('useJsonParser re-resolves when schema changes without resetting parser state', () => {
  const json = '{"a":"hi"}';
  const schemaA = s.streaming.object('root', {
    a: s.streaming.string('a'),
  });
  const schemaB = s.streaming.object('root', {
    b: s.streaming.string('b'),
  });

  const { result, rerender } = renderHook(
    ({ schema }) => useJsonParser(json, schema),
    {
      initialProps: { schema: schemaA as typeof schemaA | typeof schemaB },
    },
  );

  const firstState = result.current.parserState;

  expect(result.current.value).toEqual({ a: 'hi' });

  rerender({ schema: schemaB });

  expect(result.current.parserState).toBe(firstState);
  expect(result.current.value).toBeUndefined();
});

test('useJsonParser resolves root value when no schema and json is partial', () => {
  const { result, rerender } = renderHook(({ json }) => useJsonParser(json), {
    initialProps: { json: '[1,' },
  });

  expect(result.current.value).toEqual([1]);
  expect(result.current.parserState.complete).toBe(false);

  rerender({ json: '[1,2]' });

  expect(result.current.value).toEqual([1, 2]);
  expect(result.current.parserState.complete).toBe(true);
});

test('useJsonParser resolves partial string value when no schema', () => {
  const { result, rerender } = renderHook(({ json }) => useJsonParser(json), {
    initialProps: { json: '"he' },
  });

  expect(result.current.value).toBe('he');
  expect(result.current.parserState.complete).toBe(false);

  rerender({ json: '"hello"' });

  expect(result.current.value).toBe('hello');
  expect(result.current.parserState.complete).toBe(true);
});

test('useJsonParser suppresses a completed root when trailing input is invalid', () => {
  const { result } = renderHook(() => useJsonParser('{"a":1} trailing'));

  expect(result.current.value).toBeUndefined();
  expect(result.current.error).toBeDefined();
});

test('standalone parsing keeps the timestamp and skips custom finalization', () => {
  const timestamp = '2026-12-17T09:00:00-08:00';
  const transform = vi.fn((text: string) => new Date(text));
  const schema = s.object('Meeting', {
    start: s.custom({ schema: s.string('Time'), transform }),
  });
  const json = JSON.stringify({ start: timestamp });

  const { result } = renderHook(() => useJsonParser(json, schema));
  const start: string | undefined = result.current.value?.start;

  expect(start).toBe(timestamp);
  expect(transform).not.toHaveBeenCalled();
});
