---
title: 'Generative UI with React Components: Hashbrown React Docs'
meta:
  - name: description
    content: 'Choose trusted application components with a model and render their typed inputs.'
---

# Generative UI with React components

Generative UI lets a model choose from components your application already owns. You describe each component and its inputs; Hashbrown turns the model’s structured response into those trusted components. The model supplies data and layout choices. Your code still owns rendering, events, and access to application services.

Use it when different requests need different presentations: a product comparison, a summary card, or a small dashboard. If every answer uses the same layout, [structured output](/docs/react/concept/structured-output) is often enough. Start with one useful component, then grow the catalog when the feature needs another way to present information.

<hb-next-steps>
  <hb-next-step link="/docs/react/start/quick">
    <div>
      <hb-code />
    </div>
    <div>
      <h4>Build a React chat</h4>
      <p>Stream a plan into a card, then ask the model to change one step.</p>
    </div>
  </hb-next-step>
  <hb-next-step link="/docs/react/start/workbench">
    <div>
      <hb-components />
    </div>
    <div>
      <h4>Try the workbench</h4>
      <p>Replay the example in your browser without an API key.</p>
    </div>
  </hb-next-step>
</hb-next-steps>

<hb-diagram diagram="concept-trusted-components"> </hb-diagram>

## Expose a useful summary card

Use the endpoint and client configuration from the [Quickstart](/docs/react/start/quick). Render the component below inside the existing `HashbrownProvider`.

This complete example defines the card, exposes its two text fields, and renders assistant output. The fields are text bindings, so the model cannot inject component code or HTML. No tool or application write is involved.

```tsx
import { Fragment } from 'react';
import { s } from '@hashbrownai/core';
import { exposeComponent, useUiChat } from '@hashbrownai/react';

function BookCard({ title, summary }: { title: string; summary: string }) {
  return (
    <article>
      <h2>{title}</h2>
      <p>{summary}</p>
    </article>
  );
}

const components = [
  exposeComponent(BookCard, {
    name: 'BookCard',
    description: 'Summarize a book with its title and a short explanation.',
    props: {
      title: s.string('The book title'),
      summary: s.string('A short plain-text summary'),
    },
    children: false,
  }),
];

export function BookSummary() {
  const chat = useUiChat({
    system: 'Summarize books using one BookCard. Keep summaries concise.',
    components,
  });
  return (
    <main>
      <button
        type="button"
        disabled={chat.isLoading}
        onClick={() =>
          chat.sendMessage({
            role: 'user',
            content: 'Summarize Pride and Prejudice.',
          })
        }
      >
        Summarize
      </button>
      {chat.error && <p role="alert">The request failed.</p>}
      {chat.messages.map((message, index) =>
        message.role === 'assistant' ? (
          <Fragment key={index}>{message.ui}</Fragment>
        ) : null,
      )}
    </main>
  );
}
```

`children: false` keeps the catalog flat. Give each component a stable name and describe when it is useful. If a component performs a mutation, its event handler must check current state and permission independently of the generated props.

## Explore it in the workbench

The model selects `SummaryCard` for a [two-step plan](/docs/react/start/workbench) and supplies its props. Hashbrown parses the response as it streams. React renders the component defined by the application.

<hb-workbench lesson="generative-ui">
</hb-workbench>

### Expose one trusted component

`SummaryCard` is ordinary application code: a title, an ordered list, and an **Accept plan** button. We expose that existing component with a stable name, a description, and a schema. The model chooses from this catalog; it does not write executable component code.

<hb-code-example header="react/src/Workbench.tsx" moment="parsed-output-1">

```ts
const components = [
  exposeComponent(SummaryCard, {
    name: 'SummaryCard',
    description:
      'Propose a concise plan for the user to review and explicitly accept.',
    props: {
      title: s.string('A concise plan title'),
      steps: s.streaming.array(
        'The ordered plan steps',
        s.string('A clear, concise action'),
      ),
    },
    children: false,
  }),
];
```

</hb-code-example>

[`exposeComponent()`](/api/react/exposeComponent) connects the schema to the component’s props. A mismatched type is a build error. `children: false` disallows nested components; larger catalogs can allow children explicitly.

### Partial props and completed responses

The title uses an ordinary `s.string`. The steps use `s.streaming.array`, so resolved items can appear while the response is still arriving.

A partial value is useful feedback. It is still a preview. The workbench enables **Accept plan** only after a fresh, successfully completed response passes its two-step plan rules. Rendering the card does not update the accepted plan.

### Start and render the conversation

The checked client passes the catalog, `readContext` tool, system instruction, and capturing transport to `useUiChat()`. The [Quickstart](/docs/react/start/quick) shows the smaller tool-free setup; this lesson adds context and explicit acceptance.

Assistant messages expose `message.ui`, which React renders inside the conversation. Keep the complete message history for follow-up turns.

[Read the checked client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/react/src/Workbench.tsx). The workbench shell records requests and parsed output; React owns the live component renderer.

### Revising an accepted plan

Accepting a valid plan advances its revision from `0` to `1`. On the next turn, `readContext` returns that saved version. A request to shorten the second step produces a new proposal. The saved plan remains at revision `1` until the user accepts the revision.

### Grow the component catalog

Use descriptions that explain when a component is useful and what its props mean. Keep names stable. If the layout accepts children, use `children: 'any'` for any exposed child, or provide an explicit collection of exposed components. Those children still come from your trusted catalog.

Each prop accepts a Skillet schema or a supported Standard JSON Schema input. Conversion preserves the representable shape. Keep custom checks in application code and use Skillet markers for growing values. See [Using Zod](/docs/react/recipes/using-zod) and [Using ArkType](/docs/react/recipes/using-arktype).

### Next steps

Continue with [Tools](/docs/react/concept/functions) to inspect `readContext`, or [Structured output](/docs/react/concept/structured-output) to return the same plan as typed data. See [Streaming](/docs/react/concept/streaming) for string, array, and object streaming, and the [`useUiChat()` API](/api/react/useUiChat) for the complete options.
