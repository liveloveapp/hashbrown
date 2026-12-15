import { Chat, s } from './public_api';

test('public Chat namespace excludes core implementation namespaces', () => {
  const exportedNames = Object.keys(Chat);

  expect(exportedNames).not.toContain('Internal');
  expect(exportedNames).not.toContain('helpers');
  expect(exportedNames).toContain('Api');
});

test('s.fromJsonSchema exposes the supported JSON Schema subset', () => {
  const definition = {
    type: 'object',
    properties: { city: { type: 'string' } },
    required: ['city'],
    additionalProperties: false,
  };

  const schema = s.fromJsonSchema(definition);

  expect(s.isHashbrownType(schema)).toBe(true);
  expect(() => schema.validate({ city: 'Portland' })).not.toThrow();
  expect(() => schema.validate({ city: 42 })).toThrow();
  expect(() => s.fromJsonSchema({ oneOf: [definition] })).toThrow(/oneOf/);
});
