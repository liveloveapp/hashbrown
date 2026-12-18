import { useStructuredChat } from '@hashbrownai/react';
import { s } from '@hashbrownai/core';

/** The tag arrives after the ID. Its prefix is also a valid alternative. */
const lookupSchema = s.object('Lookup', {
  request: s.anyOf(
    ['book', 'booking'].map((kind) =>
      s.streaming.object(kind, {
        kind: s.literal(kind),
        id: s.custom({
          schema: s.streaming.string('Identifier'),
          preview: (value) => kind + ' ' + value,
          transform: (value) => Number(value),
        }),
      }),
    ),
  ),
});

/** Expose all three structured values independently to the browser test. */
export function UnionSmoke() {
  const chat = useStructuredChat({
    system: 'Look up records.',
    schema: lookupSchema,
  });
  return (
    <section>
      <button
        data-testid="send"
        onClick={() =>
          chat.sendMessage({ role: 'user', content: 'Find the booking' })
        }
      >
        Send
      </button>
      <div data-testid="preview">{chat.preview?.request.id}</div>
      <div data-testid="json">{chat.json?.request.id}</div>
      <div data-testid="result">{chat.result?.request.id}</div>
    </section>
  );
}
