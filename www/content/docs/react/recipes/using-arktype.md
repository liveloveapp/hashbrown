---
title: 'Using ArkType with Hashbrown React'
meta:
  - name: description
    content: 'Define a React tool with ArkType, check completed arguments, and reuse the schema for structured responses.'
---

# Using ArkType

An order lookup needs a string from the model and a valid order number before it can query a store. Let’s use ArkType to describe the input and check the number in a React tool.

Install `arktype` in your application with `npm install arktype` if you don’t already use it. Choose a version that exposes [Standard JSON Schema](https://standardschema.dev/) input and output converters.

<hb-diagram diagram="concept-tools-round-trip"> </hb-diagram>

## Define the tool

Use `'+': 'reject'` to close the object to extra keys. Without this rule, the exported schema can allow undeclared properties, which Skillet rejects. Use a second ArkType definition to check the order code before looking it up.

```ts
import { useTool } from '@hashbrownai/react';
import { type } from 'arktype';

const lookup = type({ '+': 'reject', code: 'string' });
const order = type({ '+': 'reject', code: /^HB-[0-9]+$/ });

function findOrder(code: string) {
  return { code, status: code === 'HB-42' ? 'shipped' : 'unknown' };
}

export function useOrderLookup() {
  return useTool({
    name: 'lookupOrder',
    description: 'Look up an order by its HB- number',
    schema: lookup,
    deps: [],
    handler: async (input) => {
      const result = order(input);
      if (result instanceof type.errors) {
        throw new Error('Expected an order like HB-42');
      }
      return findOrder(result.code);
    },
  });
}
```

Call `useOrderLookup()` at the top level of your component and pass the returned tool to the chat’s `tools` array. Try `HB-42` and then `42`. Both are strings, so both fit the model’s schema. Only the first reaches `findOrder`. Replace the sample lookup with your own authorized data access.

## Reuse the schema for a response

Pass `lookup` as the `schema` option in [structured output](/docs/react/concept/structured-output). Hashbrown converts its output shape to Skillet. The [tool](/docs/react/concept/functions) uses the input shape. Each object property must be required.

Hashbrown doesn’t call ArkType’s validator during conversion. For an answer you plan to save, wait for the run to finish successfully and check the complete value. Call `order(value)` and handle `type.errors` before reading the returned object. Avoid relying on transforms to construct values from the model’s JSON.

For a preview that grows one character at a time, mark the field with [`s.streaming.string()`](/docs/react/concept/streaming) in a Skillet schema. Keep the ArkType check for the completed value. See [Skillet schemas](/docs/react/concept/schema) for the supported JSON Schema subset.

## Explore it in the workbench

Press **Replay** in the [tool calling](/docs/react/concept/functions) example below. When the browser returns the result, choose **Source** to see the handler. Here `readContext` takes no arguments. In the order lookup above, the handler checks `order(input)` before calling `findOrder`.

<hb-workbench lesson="tools">
</hb-workbench>

You can also [run the workbench locally](/docs/react/start/workbench#run-the-example).
