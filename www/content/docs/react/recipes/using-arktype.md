---
title: 'Using ArkType with Hashbrown React'
meta:
  - name: description
    content: 'Define a React tool with ArkType, check completed arguments, and reuse the schema for structured responses.'
---

# Using ArkType

An order lookup needs a string from the model and a valid order number before it can query a store. Let’s use ArkType to describe the input and check the number in a React tool.

Install `arktype` in your application with `npm install arktype` if you don’t already use it. Choose a version that implements both [Standard JSON Schema and Standard Schema](https://standardschema.dev/).

<hb-diagram diagram="concept-tools-round-trip"> </hb-diagram>

## Define the tool

Create a file named `lookup-order.ts`. We’ll reuse its `order` schema for the response.

Use `'+': 'reject'` to close the object to extra keys. Without this rule, the exported schema can allow undeclared properties, which Skillet rejects. Use a regular expression to check the order code before the lookup.

```ts
import { useTool } from '@hashbrownai/react';
import { type } from 'arktype';

export const order = type({ '+': 'reject', code: /^HB-[0-9]+$/ });

function findOrder(code: string) {
  return { code, status: code === 'HB-42' ? 'shipped' : 'unknown' };
}

export function useOrderLookup() {
  return useTool({
    name: 'lookupOrder',
    description: 'Look up an order by its HB- number',
    schema: order,
    deps: [],
    handler: async ({ code }) => findOrder(code),
  });
}
```

Call `useOrderLookup()` at the top level of your component and pass the returned tool to the chat’s `tools` array. Try `HB-42` and then `42`. Only `HB-42` reaches the handler. If the model supplies `42`, the tool call keeps that value in `args.code` and its result is rejected. Replace the sample lookup with your own authorized data access.

## Reuse the schema for a response

Pass `order` as the `schema` in [structured chat or completion](/docs/react/concept/structured-output). When ArkType supplies both Standard JSON Schema and Standard Schema, Hashbrown sends its input shape to the model and calls its validator on the completed answer. A successful transform becomes the `result`. If you add a transform, the tool handler receives that same output type. Remove any duplicate parsing inside the handler.

What if I want to see the order code as the model writes it? I'll describe the [streaming field](/docs/react/concept/streaming) with Skillet and keep my ArkType validator.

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

Use `schema: orderResponse` in the same call. You can also pass the Skillet `schema` and `validator: order` directly as sibling options. Choose one approach. A draft can show `HB-`. If the model finishes with `42`, inspect `validation.issues` when the status is `invalid`. Only a matching code like `HB-42` produces a result. This also works when the library can't export one of your rules to JSON Schema.

## Explore it in the workbench

Let's try a rule that needs two fields. In the [pickup window example](/docs/react/start/workbench), Skillet, Zod and ArkType all reject a pickup that ends when it starts. Look at **Same instant** in the results to compare 9 a.m. Pacific with 5 p.m. UTC on December 18.

The last two rows check individual timestamps. ArkType's `string.date.iso.parse` accepts a time without an offset as local time. If you need an explicit offset, check the string before converting it to a `Date`.

<hb-workbench lesson="schema-interop">
</hb-workbench>
