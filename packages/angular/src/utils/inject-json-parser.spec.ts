import { signal } from '@angular/core';
import { s } from '@hashbrownai/core';
import { injectJsonParser } from './inject-json-parser.fn';

test('injectJsonParser parses growing json signals', () => {
  const schema = s.streaming.string('text');
  const json = signal('"he');
  const parser = injectJsonParser(json, schema);

  expect(parser.value()).toBe('he');
  expect(parser.parserState().complete).toBe(false);

  json.set('"hello"');

  expect(parser.value()).toBe('hello');
  expect(parser.parserState().complete).toBe(true);
});

test('injectJsonParser resets when json changes are not prefix updates', () => {
  const schema = s.streaming.string('text');
  const json = signal('"he');
  const parser = injectJsonParser(json, schema);

  expect(parser.value()).toBe('he');

  json.set('"yo"');

  expect(parser.value()).toBe('yo');
  expect(parser.parserState().complete).toBe(true);
});

test('injectJsonParser re-resolves when schema changes without resetting parser state', () => {
  const json = signal('{"a":"hi"}');
  const schemaA = s.streaming.object('root', {
    a: s.streaming.string('a'),
  });
  const schemaB = s.streaming.object('root', {
    b: s.streaming.string('b'),
  });
  const schemaSignal = signal<typeof schemaA | typeof schemaB>(schemaA);
  const parser = injectJsonParser(json, schemaSignal);

  const firstState = parser.parserState();

  expect(parser.value()).toEqual({ a: 'hi' });

  schemaSignal.set(schemaB);

  expect(parser.parserState()).toBe(firstState);
  expect(parser.value()).toBeUndefined();
});

test('injectJsonParser resolves root value when no schema and json is partial', () => {
  const json = signal('[1,');
  const parser = injectJsonParser(json);

  expect(parser.value()).toEqual([1]);
  expect(parser.parserState().complete).toBe(false);

  json.set('[1,2]');

  expect(parser.value()).toEqual([1, 2]);
  expect(parser.parserState().complete).toBe(true);
});

test('injectJsonParser resolves partial string value when no schema', () => {
  const json = signal('"he');
  const parser = injectJsonParser(json);

  expect(parser.value()).toBe('he');
  expect(parser.parserState().complete).toBe(false);

  json.set('"hello"');

  expect(parser.value()).toBe('hello');
  expect(parser.parserState().complete).toBe(true);
});

test('injectJsonParser suppresses a completed root when trailing input is invalid', () => {
  const json = signal('{"a":1} trailing');

  const parser = injectJsonParser(json);

  expect(parser.value()).toBeUndefined();
  expect(parser.error()).toBeDefined();
});

test('standalone parsing keeps the timestamp and skips custom finalization', () => {
  const timestamp = '2026-12-17T09:00:00-08:00';
  const transform = vi.fn((text: string) => new Date(text));
  const schema = s.object('Meeting', {
    start: s.custom({ schema: s.string('Time'), transform }),
  });
  const json = JSON.stringify({ start: timestamp });

  const parser = injectJsonParser(signal(json), schema);
  const start: string | undefined = parser.value()?.start;

  expect(start).toBe(timestamp);
  expect(transform).not.toHaveBeenCalled();
});
