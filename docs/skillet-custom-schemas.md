# What does a meeting look like in Skillet?

This is a local implementation note for 0.10.0. The examples use the core package built from this branch. In 0.9.0, continue to validate completed values in your application.

I'd like to schedule a meeting. The model suggests a time and an agenda. I'll store the time as a string, show the agenda as it streams, and pass a `Date` to my calendar.

```ts
import { s } from '@hashbrownai/core';

const meeting = s.streaming.object('Proposed meeting', {
  startsAt: s.dateTime('Start time with a UTC offset'),
  agenda: s.streaming.string('Agenda'),
});

type Json = s.InferSchemaInput<typeof meeting>;
type Preview = s.InferPreview<typeof meeting>;
type Meeting = s.Infer<typeof meeting>;

const json: Json = {
  startsAt: '2026-12-17T09:00:00-08:00',
  agenda: 'Review the new design.',
};

const parsed = await s.parseAsync(meeting, json);

if (parsed.success) {
  console.log(parsed.value.startsAt.toISOString());
  // 2026-12-17T17:00:00.000Z
} else {
  for (const issue of parsed.issues) {
    console.log(issue.path, issue.message);
  }
}
```

Notice that `json.startsAt` is still a string. It's the value I'll save with the conversation. A preview can be as small as `{ agenda: 'Review' }`. The calendar gets a meeting only after every field passes validation.

`s.dateTime()` requires seconds and a timezone, either `Z` or a numeric offset. It accepts up to three fractional digits. `s.uuid()` accepts hyphenated hexadecimal UUIDs of any version and preserves the original case.

## What if I'm already using Zod?

When the schema implements both Standard JSON Schema and Standard Schema, pass it directly to `s.parseAsync()`. Skillet uses the input converter for the JSON shape. Zod checks the completed object and returns its output.

```ts
import { z } from 'zod';

const event = z.strictObject({
  startsAt: z.iso
    .datetime({ offset: true })
    .transform((text) => new Date(text)),
  agenda: z.string(),
});

const result = await s.parseAsync(event, json);
```

The input still needs to fit the [JSON Schema subset Skillet supports](../packages/core/src/schema/from-json-schema.ts). Calling `s.fromJsonSchema()` or `s.fromStandardJsonSchema()` yourself gives you the shape alone.

## What if I want to supply my own shape?

I can describe the value in Skillet and use ArkType to check it.

```ts
import { type } from 'arktype';

const orderId = s.custom({
  schema: s.string('Order number', { pattern: '^HB-[0-9]+$' }),
  validator: type(/^HB-[0-9]+$/),
});

const order = await s.parseAsync(orderId, 'HB-42');
```

A parent validator receives the completed values of its children. For example, a validator on the meeting receives a `Date` for `startsAt`. If the timestamp fails, the parent validator never runs.

## Can I write the check myself?

```ts
const title = s.custom({
  schema: s.streaming.string('Meeting title'),
  preview: (text) => text.trimStart(),
  validate(text, ctx) {
    if (!text.trim()) ctx.addIssue({ message: 'Please provide a title.' });
  },
  transform: (text) => text.trim(),
});
```

Use either `validator` or the `validate` and `transform` callbacks. The synchronous `title.validate(json)` method checks the JSON shape only. Use `await s.parseAsync(title, json, { signal })` for the completed value. Validation issues are returned as data. Cancellation and unexpected exceptions reject the promise.

## Which branch wins?

Keep `s.anyOf()`. With distinct required string literals under the same key, Skillet caches a lookup from the original JSON tag to its branch. A prefix is provisional. Once a tag closes, the wire parser, preview and validator agree on the selected object. The model can write the tag last. The selected branch must still pass every check. No provider-specific keyword is added.

When the alternatives overlap, Skillet tries the matching branches in declaration order and stops at the first success. Each attempt sees the original input. A validation issue allows fallback. A throw or cancellation stops the operation. Look at `issue.branches` for the zero-based indexes of nested alternatives and `issue.path` for the field. Multiple attempts can run application code. Keep irreversible work in a handler. A directly supplied library union owns its own checks.

Prefer an object containing a required union field for both responses and tools. See [provider observations and reproducible cases](skillet-union-verification.md).

## What's still internal?

- [Preview processing](../packages/core/src/schema/preview.ts) supports a synchronous snapshot callback or a streaming string processor. The [tests](../packages/core/src/schema/preview.spec.ts) show how to process decoded text once across chunk boundaries.
- [Answer processing](../packages/core/src/schema/answer.ts) separates the stored JSON, the preview and the validated result. Only a successful final answer may trigger validation. The [tests](../packages/core/src/schema/answer.spec.ts) cover cancellation, incomplete documents and switching previews when a different union branch wins.
- Replaying a saved value skips custom validation by default. Set `restore: 'automatic'` only for deterministic checks that are safe to repeat. A parent cannot override a child's manual policy.

## Move structured responses from 0.9 to 0.10

Both framework adapters now consume this runtime. See [React](../www/content/docs/react/concept/structured-output.md) and [Angular](../www/content/docs/angular/concept/structured-output.md) for examples.

| In 0.9                                        | In 0.10                                                                                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Structured assistant `content`                | Render `preview`, persist `json` and use `result` after validation.                                                                          |
| React completion `output`                     | Use `preview` while streaming and `result` for application logic.                                                                            |
| Angular completion `value()` during streaming | Read `preview()`. The resource value is the validated result or `null`. Check `hasValue()` for nullable schemas.                             |
| Completed output type as a generic            | Infer from the schema or use the schema type in the structured result or resource type.                                                      |
| Library output converted to a response shape  | Libraries with both specifications supply the input shape and validate the answer automatically. Remove duplicate validation and transforms. |

For `s.node()`, the preview and result carry completion metadata. The JSON contains the original inner value. React structured chat and completion now type the existing boolean return from `reload()`.

The current turn’s latest parent answer supplies the top-level fields. The provider's `lastRunResult` is independent. Replaying history uses original assistant JSON in `content`. Call `validateMessage(id)` on structured chat to check a restored answer with the current schema. Component props remain JSON-compatible.

The standalone [React](../www/content/docs/react/recipes/json-parser.md) and [Angular](../www/content/docs/angular/recipes/json-parser.md) parsers still resolve JSON synchronously. That includes the imperative APIs. If you use `s.dateTime()`, expect a string here. Pass the completed JSON value to `s.parseAsync()` for a validated `Date`. The parser retains `s.node()` metadata.

Check definitions you import with `s.fromJsonSchema()`. Skillet rejects mismatched `enum` and `const` values, unsupported keywords within a union branch and reserved property names (`__proto__`, `constructor`, `prototype`) during conversion.

## Reopen a meeting

Use the same restoration rules for initial messages, `setMessages` and an accepted `restoreConversation` snapshot. Pass JSON values in structured message inputs. Native AG-UI snapshots carry serialized content. Check the recovery revision before adopting a snapshot. A pending browser tool requires separate, explicit recovery.

- Built-ins such as `s.dateTime()` reconstruct locally. A direct Standard Schema validator, a transform or a custom check waits by default. Use `restore: 'automatic'` only for deterministic work that's safe to repeat.
- Check every participating child before running any finalizer. A known union tag selects one branch. Otherwise, one manual candidate defers the entire answer.
- `validateMessage(id)` belongs to structured chat. It shares pending checks, rejects ineligible messages and reports schema issues on the selected answer. Unexpected exceptions reject the promise. Replacing a message, switching threads or changing validation callbacks retires a pending historical check. Live turns keep the schema they started with.
- Keep callback and library schema identities stable in React. In Angular, an immediate restore reads the latest schema signal. A new result reflects today's checks. It cannot tell you who approved a booking yesterday.

We reproduced two behaviors by calling Zod 4.6.7's `~standard.validate` directly on a strict object with a nested async string-to-Date transform. In Node, a single validation invoked the transform twice. In the Angular test environment with Zone.js 0.16.3, the nested value was a promise. Keep Zod transforms synchronous here and use Skillet for async checks. The [React tests](../packages/react/src/hooks/structured-integration.spec.tsx) and [Angular tests](../packages/angular/src/resources/structured-integration.spec.ts) cover synchronous Zod dates and asynchronous Skillet checks separately.

## Client tools

`useTool()` and `createTool()` infer `Chat.Tool<Name, Args, Result, HandlerArgs>`. The fourth type defaults to `Args`. A pending call can have partial or null arguments. The completed call keeps the model's JSON, even on rejection. A handler receives the finalized value. For example, `s.dateTime()` records a string and passes a `Date`. Restoring history never invokes a validator or handler. Replaying the canonical history preserves the argument text.

A schema implementing both Standard specifications validates automatically. Remove redundant library parsing in existing handlers, especially when a transform changes the input type. For Skillet, supply `validator` on the framework helper or compose it with `s.custom({ schema, validator })` when constructing a core tool directly. React refreshes the schema and handler together when `deps` changes. A schema-free React handler receives its abort signal as documented.

A failed check skips the handler. Inspect `Chat.ToolValidationError.issues` on the rejected result locally. The continuation carries the original arguments and a generic error. Malformed JSON remains a syntax error. Cancellation while awaiting validation prevents invocation. Keep validators pure. Some library versions can start an async transform during synchronous detection and then run it again in async mode.

A converter without a validator uses the converted input shape. Raw JSON Schema still describes the provider request only. Use `s.fromJsonSchema()` for supported shapes or validate them yourself. Enforce authorization and validation on the server for server-executed tools.
