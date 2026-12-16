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

Press **Replay** to see the plan take shape. Choose **Inspect** on the first step to read the response schema, then compare it with the parsed plan.

<hb-workbench lesson="schemas">
</hb-workbench>

A schema describes the data our application expects. Let’s use the same two-step plan: a title and an array of steps. We can use this contract for typed model output and inspect it beside the values Hashbrown resolves.

Skillet is exported as `s` from `@hashbrownai/core`. Its TypeScript API describes response shapes, tool arguments, and trusted component props, including which values can appear while output streams.

### Run the workbench

Choose **Live** to try it yourself, or [run the workbench on your machine](/docs/angular/start/workbench#run-the-example). On narrow screens, open the full workbench with **↗** for Live.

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

### Inspect the contract and the preview

Choose **Inspect**, then **Raw events and inspector**. **Schema** shows the response contract for this lesson. **Preview validation** keeps the parsed preview, application-rule check, and response status separate. A preview can match the plan rules while the response is still in progress; **Accept plan** remains disabled.

Send the first prompt, review the completed plan, and accept it. Then send the follow-up. The response uses the same contract while the data changes. A schema describes fields; it does not grant permission to change application state.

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

An object describes the fields in its shape. If the interface supports different response kinds, give each kind an explicit literal tag:

```ts
const responseSchema = s.anyOf([
  s.object('A draft', {
    type: s.literal('Draft'),
    name: s.string('The proposed name'),
  }),
  s.object('A clarification request', {
    type: s.literal('Clarification'),
    question: s.string('What we need to ask the user'),
  }),
]);
```

Your interface can branch on `type`. This is useful when the model should ask for missing information instead of inventing a required value. Use `s.nullish()` as a branch when your contract explicitly permits a nullish value.

### Add constraints deliberately

```ts
const quantity = s.integer('The retry count', { minimum: 1, maximum: 20 });
const tags = s.array('Tags', s.string('One tag'), { minItems: 1, maxItems: 5 });
const username = s.string('A handle', { pattern: '^@[a-z0-9_]+$' });
```

Numeric constraints include bounds and `multipleOf`. Arrays support `minItems` and `maxItems`. Strings support `pattern` and supported `format` hints. A string's `format` is forwarded to the provider but is not validated by Hashbrown on the client; validate it in your application when required.

Keep application checks close to the action they protect. The workbench separately validates a nonempty title of at most 120 characters and exactly two nonempty steps of at most 200 characters before Accept plan. That makes the difference between the model's response contract and the application's accepted values visible. A schema does not establish ownership, permission, inventory availability, or successful completion of a run.

### Use another schema library

Hashbrown reads the input or output shape from a library that implements [Standard JSON Schema](https://standardschema.dev/). Tools and component props use the input shape. Structured responses use the output shape. Hashbrown converts that shape to JSON Schema Draft 7, then to Skillet. See [Using Zod](/docs/angular/recipes/using-zod) and [Using ArkType](/docs/angular/recipes/using-arktype) for working tools.

**Conversion does not run the library’s validator.** A custom check can disappear during conversion. A transform can also prevent conversion entirely. Validate the completed value with your original library before acting on it. A schema with only `~standard.validate` cannot describe the shape to the model.

Use `s.InferSchemaInput<T>` and `s.InferSchemaOutput<T>` for reusable types. For explicit conversion, call `s.fromStandardJsonSchema(schema, { mode: 'input' })` or select `'output'` for a response. To show a growing string or array, describe that field with [Skillet streaming markers](/docs/angular/concept/streaming).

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

The converter supports a subset of Draft 7 including primitive values, arrays with one item schema, objects, enums, literals, and `anyOf`. Unsupported keywords such as `oneOf`, `$ref`, and `minLength` throw during conversion. Invalid values throw when you call `validate()`. The inferred result is `unknown` because the definition is read at runtime. Use a typed Skillet or Standard JSON Schema definition when you need inferred fields.

### Next steps

Use [Structured output](/docs/angular/concept/structured-output) to generate and review the two-step plan with this schema. Use [Exposing components](/docs/angular/concept/components) to validate generated component props, or [Tool calling](/docs/angular/concept/functions) to describe arguments for an application function.
