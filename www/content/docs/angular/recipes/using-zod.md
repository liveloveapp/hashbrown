---
title: 'Using Zod with Hashbrown Angular'
meta:
  - name: description
    content: 'Define an Angular tool with Zod, check completed arguments, and reuse the schema for structured responses.'
---

# Using Zod

An order lookup needs a string from the model and a valid order number before it can query a store. Let’s use Zod to describe the input and check the number in an Angular tool.

Install `zod` in your application with `npm install zod` if you don’t already use it. Choose a version that implements both [Standard JSON Schema and Standard Schema](https://standardschema.dev/).

<hb-diagram diagram="concept-tools-round-trip"> </hb-diagram>

## Define the tool

Create a file named `lookup-order.ts`. We’ll reuse its `order` schema for the response.

Use `z.strictObject()` for the model’s input. A regular `z.object()` can allow extra keys in its exported input schema, which Skillet rejects. Add a refinement to check the order code before the lookup.

```ts
import { createTool } from '@hashbrownai/angular';
import { z } from 'zod';

const lookup = z.strictObject({ code: z.string() });
export const order = lookup.refine(({ code }) => /^HB-[0-9]+$/.test(code));

function findOrder(code: string) {
  return { code, status: code === 'HB-42' ? 'shipped' : 'unknown' };
}

export const orderLookup = createTool({
  name: 'lookupOrder',
  description: 'Look up an order by its HB- number',
  schema: order,
  handler: async ({ code }) => findOrder(code),
});
```

Pass `orderLookup` to the chat’s `tools` array. Try `HB-42` and then `42`. Only `HB-42` reaches the handler. If the model supplies `42`, the tool call keeps that value in `args.code` and its result is rejected. Replace the sample lookup with your own authorized data access.

## Reuse the schema for a response

Pass `order` as the `schema` in [structured chat or completion](/docs/angular/concept/structured-output). When Zod supplies both Standard JSON Schema and Standard Schema, Hashbrown sends its input shape to the model and calls its validator on the completed answer. A successful transform becomes the `result`. If you add a transform, the tool handler receives that same output type. Remove any duplicate parsing inside the handler.

What if I want to see the order code as the model writes it? I'll describe the [streaming field](/docs/angular/concept/streaming) with Skillet and keep my Zod validator.

```ts
import { s } from '@hashbrownai/core';
import { order } from './lookup-order';

export const orderResponse = s.custom({
  schema: s.streaming.object('Order lookup', {
    code: s.streaming.string('Order code, for example HB-42'),
  }),
  validator: order,
});
```

Use `schema: orderResponse` in the same call. You can also pass the Skillet `schema` and `validator: order` directly as sibling options. Choose one approach. A draft can show `HB-`. If the model finishes with `42`, read `validation()` and inspect its `issues` when the status is `invalid`. Only a matching code like `HB-42` produces a result. This also works when the library can't export one of your rules to JSON Schema.

## Check a saved answer

A directly supplied Zod schema waits for you to call [`chat.validateMessage(id)`](/docs/angular/concept/structured-output#reopen-a-conversation) when you reopen a chat. That's true even if your transform only trims a string.

I'd keep the Zod transform synchronous. In our tests, Zod 4.6.7 tried an async transform twice during a single Standard Schema validation. In our Angular tests with Zone.js, an async Zod transform also left a promise in a field where I expected a `Date`. For a request to your server, use an async `validate` callback on [`s.custom()`](/docs/angular/concept/schema#customize-a-field) with a Skillet shape. Keep writes in the tool handler.

## Explore it in the workbench

Let's try a rule that needs two fields. In the [pickup window example](/docs/angular/start/workbench), Skillet, Zod and ArkType all reject a pickup that ends when it starts. Look at **Same instant** in the results to compare 9 a.m. Pacific with 5 p.m. UTC on December 18.

The last two rows check individual timestamps. The Zod schema uses `z.iso.datetime({ offset: true })`. It rejects a missing offset. Its transform converts the value to a JavaScript `Date`, which keeps only milliseconds.

<hb-workbench lesson="schema-interop">
</hb-workbench>
