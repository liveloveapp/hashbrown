---
title: 'Skillet schemas: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Describe response values, tool arguments, and component inputs with Skillet schemas.'
---

# Skillet schemas

A schema is a contract for values: which fields exist, what each field means, and which types are allowed. Hashbrown uses schemas for tool arguments, structured responses, and component inputs. Keeping that contract beside the feature makes the model’s options and the application’s expectations easier to compare.

Skillet is exported as `s` from `@hashbrownai/core`. Its schemas also infer TypeScript types, so you can describe a value once and reuse that description in your UI. Use descriptions to explain meaning, constraints to bound values, and ordinary application checks for facts a schema cannot establish, such as whether a delivery date is available.

<hb-diagram diagram="concept-schema-consumers"> </hb-diagram>

## Describe an application contract

Create `reading-schema.ts` in an application with `@hashbrownai/core` installed. This module has no provider or framework dependency.

```ts
import { s } from '@hashbrownai/core';

export const readingRequestSchema = s.object('A book request', {
  title: s.string('The requested book title'),
  copies: s.integer('Copies requested', { minimum: 1, maximum: 20 }),
  format: s.enumeration('Preferred edition', {
    paperback: 'A physical paperback edition',
    ebook: 'A digital edition',
  }),
});

export type ReadingRequest = s.Infer<typeof readingRequestSchema>;

export const exampleRequest: ReadingRequest = {
  title: 'Pride and Prejudice',
  copies: 2,
  format: 'paperback',
};
```

Pass `readingRequestSchema` as the `schema` option of `structuredChatResource()`. The [structured output example](/docs/angular/concept/structured-output) supplies the complete framework component and Quickstart prerequisites. Use the inferred type for application code; a TypeScript annotation alone does not validate untrusted JSON at runtime.

The copy bound describes allowed values. It cannot tell us whether two copies exist or whether this user can reserve them. Check those facts at the action boundary. If a required field may be unknown, model that possibility explicitly rather than relying on an instruction to produce an invalid object.

## Explore it in the workbench

The [two-step plan](/docs/angular/start/workbench) uses a single Skillet schema for its title and steps. The schema determines which values Hashbrown can expose while the response streams.

<hb-workbench lesson="schemas">
</hb-workbench>

### Describe the plan

Both frameworks and the server use this shared schema:

<hb-code-example header="runtime/workbench.ts" moment="parsed-output-1">

```ts
export const workbenchPlanSchema = s.object('A two-step plan proposal', {
  title: s.string('A concise plan title'),
  steps: s.streaming.array(
    'Exactly two concise steps',
    s.string('A clear action'),
  ),
});
```

</hb-code-example>

The descriptions tell the model what the fields mean. `s.Infer<typeof workbenchPlanSchema>` derives the TypeScript response type from this same schema.

The array is streaming, while its step strings are ordinary strings. Resolved items can appear before the response ends. The [Streaming](/docs/angular/concept/streaming) lesson also marks the title as a streaming string, so we can compare the boundaries.

### Validation during streaming

A partial plan can already satisfy every field constraint while the provider is still generating tokens. The application must also verify successful completion and the current revision before it commits the result.

### Keep the complete example close

The [checked Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/structured-workbench.ts) selects the lesson schema and passes it to `structuredChatResource()`. [Structured output](/docs/angular/concept/structured-output) explains the full request and explicit acceptance flow.

### Choose the fields your interface needs

| Value                  | Skillet example                                  |
| ---------------------- | ------------------------------------------------ |
| Text                   | `s.string('The plan title')`                     |
| Whole number           | `s.integer('The retry count')`                   |
| Number with fractions  | `s.number('The measured weight')`                |
| True or false          | `s.boolean('Whether the item is checked')`       |
| One fixed value        | `s.literal('Draft')`                             |
| One of several strings | `s.enumeration('Priority', ['low', 'high'])`     |
| Named fields           | `s.object('A plan', { name: s.string('Name') })` |
| Repeated values        | `s.array('Tags', s.string('One tag'))`           |

### Choose a branch with a union

What should the model do if I ask it to schedule a meeting and forget to tell it when? I'd like it to ask me a question. Once it has a start time, I'd like a `Date` I can use in my calendar.

```ts
import { s } from '@hashbrownai/core';

const responseSchema = s.object('Scheduling response', {
  reply: s.anyOf([
    s.object('Schedule a meeting', {
      kind: s.literal('meeting'),
      start: s.dateTime('Start time with a time zone'),
    }),
    s.object('Ask for the missing information', {
      kind: s.literal('question'),
      text: s.streaming.string('What do you need to know?'),
    }),
  ]),
});

const parsed = await s.parseAsync(responseSchema, {
  reply: { kind: 'meeting', start: '2026-12-17T09:00:00-08:00' },
});

if (parsed.success && parsed.value.reply.kind === 'meeting') {
  const start = parsed.value.reply.start;
  console.log(start.toISOString()); // 2026-12-17T17:00:00.000Z
}
```

How does `s.anyOf()` know to check the date? Both objects require `kind`, and each declares a different string literal. Skillet detects that property automatically. You can name it `type`, `action` or whatever fits your application. If more than one field qualifies, Skillet uses the first one in the first object's key order.

The model can write the fields in either order. Until the closing quote arrives, `"book` could still become `"booking"`. Treat a preview as provisional. Once the tag closes, Skillet checks the selected branch, including its other required fields. A missing or unknown tag fails the shape check. A meeting with a bad date can't become a question.

For [structured responses](/docs/angular/concept/structured-output), `json.reply.start` keeps the original string. The completed `result` gives you a `Date` on the meeting branch. A [client tool](/docs/angular/concept/functions) gets that same checked value in its handler.

**Keep an object at the root.** Put the alternatives under a required property like `reply`. OpenAI and Azure OpenAI rejected a top-level `anyOf` in our structured response and tool checks. The Anthropic adapter also requires an object for tool parameters. Skillet keeps the provider's JSON Schema unchanged.

#### What if the shapes overlap?

Suppose an order number and a customer number are both strings. One starts with `ORD-` and the other starts with `CUS-`. Let's use the same JSON shape for both.

```ts
import { s } from '@hashbrownai/core';

function identifier(prefix: string) {
  return s.custom({
    schema: s.streaming.string('Identifier'),
    validate(value, ctx) {
      if (!value.startsWith(prefix)) {
        ctx.addIssue({ message: `Expected a ${prefix} identifier.` });
      }
    },
    transform: (value) => value.slice(prefix.length),
  });
}

const id = s.anyOf([identifier('ORD-'), identifier('CUS-')]);
const parsed = await s.parseAsync(id, 'CUS-42');
// { success: true, value: '42' }
```

Skillet checks the JSON shapes first, then tries matching branches in declaration order. An ordinary issue lets the next branch try the original value. The first successful branch supplies the result and its preview. A thrown error or cancellation stops the attempt. Keep side effects in the handler because more than one validator can run.

Duplicate tags, a catch-all object or a nonliteral alternative also use this ordered path. If every matching check fails, you keep the JSON and the last usable preview. Look at `issues` for each field's `path` and the zero-based `branches` indexes, outermost first. If you supply a library union directly, the library chooses its own validation branch.

Use `s.nullish()` as a branch when a required field can hold null.

### Add constraints deliberately

```ts
const quantity = s.integer('The retry count', { minimum: 1, maximum: 20 });
const tags = s.array('Tags', s.string('One tag'), { minItems: 1, maxItems: 5 });
const username = s.string('A handle', { pattern: '^@[a-z0-9_]+$' });
```

Numeric constraints include bounds and `multipleOf`. Arrays support `minItems` and `maxItems`. Strings support `pattern` and supported `format` hints. A string's `format` is forwarded to the provider but is not validated by Hashbrown on the client; validate it in your application when required.

Keep application checks close to the action they protect. The workbench separately validates a nonempty title of at most 120 characters and exactly two nonempty steps of at most 200 characters before accepting a plan. A schema does not establish ownership, permission, inventory availability, or successful completion of a run.

### Use another schema library

How do you describe a date to the model when your application expects a `Date`? A library can implement two parts of [Standard Schema](https://standardschema.dev/). Standard JSON Schema describes the JSON the model needs to write. Standard Schema validates that JSON and can return a different type.

For structured chat, structured completion, [client tools](/docs/angular/concept/functions) and `s.parseAsync()`, a schema with both capabilities uses its **input** shape and runs its validator automatically. A converter alone supplies the output shape for responses and the input shape for tools. A validator alone needs a Skillet shape. Tool handlers receive the final value, while `toolCall.args` keeps the JSON. Component props remain JSON-compatible.

Use `s.InferSchemaInput<T>` for the JSON, `s.InferPreview<T>` for the draft and `s.InferSchemaOutput<T>` for the result. To extract a shape explicitly, use `s.fromStandardJsonSchema(schema, { mode: 'input' })`. Conversion alone doesn't preserve the validator.

### When does a string become a Date?

I can give Skillet a string and get a `Date` back. Let's try it without calling a model.

```ts
import { s } from '@hashbrownai/core';

const start = s.dateTime('Start time with a UTC offset');
const json = '2026-12-17T09:00:00-08:00';
const parsed = await s.parseAsync(start, json);

if (parsed.success) {
  console.log(parsed.value.toISOString()); // 2026-12-17T17:00:00.000Z
} else {
  console.log(parsed.issues);
}
```

Pass the JSON value to `s.parseAsync()`. If you're reading a JSON document from storage, decode it first. A synchronous parser or `schema.validate()` checks the JSON shape. It won't run your custom transform.

- `s.dateTime()` requires a calendar date, `T`, hours, minutes, seconds and either `Z` or an explicit offset such as `-08:00`. You can include up to three fractional digits. A date alone or a local time without an offset fails validation.
- `s.uuid()` checks the hyphenated hexadecimal form. It preserves case and doesn't require a particular UUID version.

Both can run when you reopen a conversation. For the original timestamp, including the offset, keep the JSON.

### Customize a field

I'd like to show a title while the model writes it and trim the title before I save it.

```ts
import { s } from '@hashbrownai/core';

const title = s.custom({
  schema: s.streaming.string('Title'),
  validate(value, ctx) {
    if (!value.trim()) ctx.addIssue({ message: 'Enter a title.' });
  },
  transform: (value) => value.trim(),
  restore: 'automatic',
});
```

Use `preview` for synchronous formatting as the value streams. Run asynchronous checks in `validate`. You can use `validator` in place of `validate` and `transform` to reuse a library schema. See [Using Zod](/docs/angular/recipes/using-zod) and [Using ArkType](/docs/angular/recipes/using-arktype).

I can trim the title every time I [reopen a conversation](/docs/angular/concept/structured-output#reopen-a-conversation). That's why I opted in to `restore: 'automatic'`. For a calendar lookup I'd use the default, `'manual'`. Keep preview functions pure. They can run in either mode.

To count line breaks as a string grows, [process just the new text](/docs/angular/concept/streaming#count-lines-as-they-arrive). Choose either `stream` or `preview`. Wrap a Skillet shape once with `s.custom()`. You can put custom fields inside an object or array and validate the parent after its children succeed.

Use `ctx.addIssue({ message, path })` for a validation failure. A path such as `['items', 0, 'name']` is relative to the value you're checking. Pass `ctx.signal` along to asynchronous work. A thrown exception or an aborted check rejects `s.parseAsync()`. Handle that separately from a result with `success: false`.

When restoring a conversation, Hashbrown checks whether it can process the entire answer automatically before running a transform. One manual check anywhere in an object or array puts the whole answer on hold. In `s.anyOf()`, a known discriminator selects the branch to check. When several branches fit, every candidate has to allow automatic restoration. A parent can't override a manual child.

What if a check needs two fields? In the [pickup window example](https://workbench.hashbrown.dev/angular.html?lesson=custom-schema), `s.dateTime()` converts both timestamps to dates. The object's `s.custom()` validator compares them and reports an issue on `end` when the window ends at the same time it starts.

### Import JSON Schema

If your application already owns a JSON Schema document, convert it once with `s.fromJsonSchema()`. You can pass the result to a tool or use it as a structured response schema.

```ts
import { s } from '@hashbrownai/core';

const lookup = s.fromJsonSchema({
  type: 'object',
  properties: { code: { type: 'string', pattern: '^HB-[0-9]+$' } },
  required: ['code'],
  additionalProperties: false,
});

lookup.validate({ code: 'HB-42' });
```

Every object must declare `properties`, list all keys in `required`, and set `additionalProperties: false`. Use `anyOf` with a `{ type: 'null' }` branch when a required key can hold null.

In 0.10.0, Skillet checks each branch as it imports the schema. If you declare a `type` alongside `enum` or `const`, each value must match that type. For example, `{ type: 'integer', enum: [1, '2'] }` fails because `'2'` is a string. Skillet also rejects the reserved property names `__proto__`, `constructor` and `prototype`.

The converter supports a subset of Draft 7 including primitive values, arrays with one item schema, objects, enums, literals, and `anyOf`. Unsupported keywords such as `oneOf`, `$ref`, and `minLength` throw during conversion. Invalid values throw when you call `validate()`. The inferred result is `unknown` because the definition is read at runtime. Use a typed Skillet or Standard JSON Schema definition when you need inferred fields.

### Next steps

Use [Structured output](/docs/angular/concept/structured-output) to generate and review the two-step plan with this schema. Use [Exposing components](/docs/angular/concept/components) to validate generated component props, or [Tool calling](/docs/angular/concept/functions) to describe arguments for an application function.
