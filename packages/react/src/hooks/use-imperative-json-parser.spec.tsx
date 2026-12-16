import { act, renderHook } from '@testing-library/react';
import { s } from '@hashbrownai/core';
import { useImperativeJsonParser } from './use-imperative-json-parser';

test('useImperativeJsonParser preserves identity for unchanged branches', () => {
  const schema = s.streaming.object('obj', {
    a: s.streaming.array('a', s.string('a')),
    b: s.streaming.array('b', s.string('b')),
  });

  const { result } = renderHook(() => useImperativeJsonParser(schema));

  act(() => {
    result.current.parseChunk('{"a":["x"],');
  });

  const firstValue = result.current.value;
  const firstA = firstValue?.a;
  const firstB = firstValue?.b;

  expect(firstValue).toEqual({ a: ['x'], b: [] });

  act(() => {
    result.current.parseChunk('"b":["y"]}');
  });

  const secondValue = result.current.value;

  expect(secondValue).toEqual({ a: ['x'], b: ['y'] });
  expect(secondValue?.a).toBe(firstA);
  expect(secondValue?.b).not.toBe(firstB);
});

test('useImperativeJsonParser streams partial string values', () => {
  const schema = s.streaming.string('text');
  const { result } = renderHook(() => useImperativeJsonParser(schema));

  act(() => {
    result.current.parseChunk('"he');
  });

  expect(result.current.value).toBe('he');
  expect(result.current.error).toBeUndefined();
  expect(result.current.parserState.complete).toBe(false);

  act(() => {
    result.current.parseChunk('llo"');
  });

  expect(result.current.value).toBe('hello');
  expect(result.current.parserState.complete).toBe(true);
});

test('useImperativeJsonParser preserves streaming array identity when no new match', () => {
  const schema = s.streaming.array('arr', s.string('str'));
  const { result } = renderHook(() => useImperativeJsonParser(schema));

  act(() => {
    result.current.parseChunk('["a","b');
  });

  const firstValue = result.current.value;

  act(() => {
    result.current.parseChunk('c');
  });

  const secondValue = result.current.value;

  expect(firstValue).toEqual(['a']);
  expect(secondValue).toEqual(['a']);
  expect(secondValue).toBe(firstValue);
});

test('useImperativeJsonParser does not reset when schema instances are structurally identical', () => {
  const makeSchema = () =>
    s.streaming.object('obj', {
      text: s.streaming.string('text'),
    });

  const { result, rerender } = renderHook(
    ({ schema }) => useImperativeJsonParser(schema),
    {
      initialProps: { schema: makeSchema() },
    },
  );

  act(() => {
    result.current.parseChunk('{"text":"he');
  });

  rerender({ schema: makeSchema() });

  act(() => {
    result.current.parseChunk('llo"}');
  });

  expect(result.current.error).toBeUndefined();
  expect(result.current.value).toEqual({ text: 'hello' });
});

test('useImperativeJsonParser exposes parser errors without schema', () => {
  const { result } = renderHook(() => useImperativeJsonParser());

  act(() => {
    result.current.parseChunk('{"a":1,]');
  });

  expect(result.current.value).toBeUndefined();
  expect(result.current.error).toBeDefined();
  expect(result.current.parserState.error).not.toBeNull();
});

test('useImperativeJsonParser suppresses a completed root when trailing input is invalid', () => {
  const { result } = renderHook(() => useImperativeJsonParser());

  act(() => {
    result.current.parseChunk('{"a":1} trailing');
  });

  expect(result.current.value).toBeUndefined();
  expect(result.current.error).toBeDefined();
});

test('useImperativeJsonParser resolves root value when no schema and JSON completes', () => {
  const { result } = renderHook(() => useImperativeJsonParser());

  act(() => {
    result.current.parseChunk('{"a":1}');
  });

  expect(result.current.value).toEqual({ a: 1 });
  expect(result.current.error).toBeUndefined();
  expect(result.current.parserState.complete).toBe(true);
});

test('useImperativeJsonParser returns root resolvedValue even when JSON is incomplete', () => {
  const { result } = renderHook(() => useImperativeJsonParser());

  act(() => {
    result.current.parseChunk('[1,');
  });

  expect(result.current.value).toEqual([1]);
  expect(result.current.parserState.complete).toBe(false);
});

test('useImperativeJsonParser returns root partial value when JSON is incomplete', () => {
  const { result } = renderHook(() => useImperativeJsonParser());

  act(() => {
    result.current.parseChunk('"he');
  });

  expect(result.current.value).toBe('he');
  expect(result.current.parserState.complete).toBe(false);
});

test('useImperativeJsonParser reset clears resolved value', () => {
  const schema = s.streaming.string('text');
  const { result } = renderHook(() => useImperativeJsonParser(schema));

  act(() => {
    result.current.parseChunk('"he');
  });

  expect(result.current.value).toBe('he');

  act(() => {
    result.current.reset();
  });

  expect(result.current.value).toBeUndefined();
  expect(result.current.error).toBeUndefined();
});

test('standalone parsing keeps the timestamp and skips custom finalization', () => {
  const timestamp = '2026-12-17T09:00:00-08:00';
  const transform = vi.fn((text: string) => new Date(text));
  const schema = s.object('Meeting', {
    start: s.custom({ schema: s.string('Time'), transform }),
  });
  const json = JSON.stringify({ start: timestamp });

  const { result } = renderHook(() => useImperativeJsonParser(schema));
  act(() => result.current.parseChunk(json));
  const start: string | undefined = result.current.value?.start;

  expect(start).toBe(timestamp);
  expect(transform).not.toHaveBeenCalled();
});
