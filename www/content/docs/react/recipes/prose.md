---
title: 'Prose in React: Streaming Markdown'
meta:
  - name: description
    content: 'Render streaming Markdown, resolve footnote citations, and distinguish parser completion from request success.'
---

# Prose in React

Streaming Markdown turns a growing assistant string into readable headings, lists, links, and citations. Use it when the answer is prose and the reader benefits from seeing it before the request finishes. The conversation API owns messages and cancellation; the renderer owns formatting.

Let’s build a help panel that explains a returns policy. We will render the original assistant text as it grows, and finish parsing when the request stops, including a stopped or failed partial answer.

<hb-diagram diagram="recipe-markdown-finalization"> </hb-diagram>

## Render a help reply

Start with the [React Quickstart](/docs/react/start/quick). The following frontend example uses its configured Hashbrown provider and same-origin `/api/chat` endpoint. Keep the provider key and model configuration on the server. Mount the component beneath `HashbrownProvider` and keep it mounted for the conversation lifetime.

```tsx
import { ProseRenderer, useChat } from '@hashbrownai/react';

export function ReturnsHelp() {
  const chat = useChat({
    system:
      'Explain this public returns policy in Markdown: unused items may be returned within 30 days with a receipt.',
  });
  return (
    <section aria-label="Returns help">
      <button
        disabled={chat.isLoading}
        onClick={() =>
          chat.sendMessage({
            role: 'user',
            content: 'What do I need to return an item?',
          })
        }
      >
        Explain the policy
      </button>
      {chat.messages.map((message) =>
        message.role === 'assistant' && typeof message.content === 'string' ? (
          <ProseRenderer key={message.id} isComplete={!chat.isLoading}>
            {message.content}
          </ProseRenderer>
        ) : null,
      )}
      {chat.error && <p role="alert">The reply could not finish. Try again.</p>}
      <button disabled={!chat.isLoading} onClick={() => chat.stop()}>
        Stop
      </button>
    </section>
  );
}
```

The fixed prompt keeps this screen small. Replace it with a labelled composer for an open conversation. `isComplete` finalizes Markdown parsing; it does not report request success. Keep failure and cancellation visible separately. If you add citations, use the renderer’s citation event and resolved URL rather than guessing references from the source string. A rendered citation does not prove retrieval or factual accuracy.

## Explore it in the workbench

The browser’s `readContext` tool supplies a [two-step plan](/docs/react/start/workbench) to `/api/workbench/prose`. The response streams Markdown through AG-UI events. Prose can render a heading before the list is complete and resolve a footnote when its URL arrives.

<hb-workbench lesson="prose">
</hb-workbench>

## Give a reference a clear meaning

The example supplies this public source directly:

<hb-code-example header="runtime/workbench-recipes.ts">

```ts
export const workbenchMarkdownSource = 'https://hashbrown.dev';
```

</hb-code-example>

The citation does not verify the explanation or prove that the model retrieved the page. It demonstrates a reference rendered from the supplied Markdown. An unresolved marker has no usable source URL yet and cannot open source details.

The citation event includes the reference ID, number, and URL. Associate it with the originating message so a follow-up can reuse the same footnote number.

## Finalize parsing separately from success

`isComplete` tells Prose that the current text has ended. It does not mean the answer succeeded. Finalize a stopped or failed partial reply too, and report the request outcome separately.

## Use the framework API

The shared text client also hosts the plain-text onboarding lessons. Prose uses `workbenchTextSystem` and `readContext`; its renderer handles the streamed Markdown:

<hb-code-example header="react/src/ProseWorkbench.tsx" moment="parsed-text-1">

```tsx
const chat = useChat({
  system:
    lesson.id === 'system-instructions'
      ? workbenchBrowserInstructions
      : plain
        ? workbenchConversationSystem
        : workbenchTextSystem,
  tools: plain ? [] : [readContext],
  transport,
});
```

</hb-code-example>

## Implementation

- [Framework client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/react/src/ProseWorkbench.tsx).
- [Shared recipe contracts](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-recipes.ts).
- [Renderer API](/api/react/ProseRendererProps) and [exposeMarkdown](/api/react/exposeMarkdown).

When upgrading to 0.9.0, see the [prose rename guide](/docs/react/migrations/prose). For older parser integrations, see [v0.6 parser migration notes](/docs/react/migrations/v0-6#prose-and-json-parser-internals). Continue with [Streaming](/docs/react/concept/streaming) for typed props and [Debugging](/docs/react/concept/debugging) for request failures.
