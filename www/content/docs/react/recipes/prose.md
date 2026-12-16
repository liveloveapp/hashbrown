---
title: 'Prose in React: Streaming Markdown'
meta:
  - name: description
    content: 'Render streamed assistant Markdown, handle completion and citations, then inspect the recorded workbench conversation.'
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

Press **Replay** below to watch Prose render a recorded reply about a two-step plan. Choose **Inspect** to compare the incoming Markdown with the formatted reply. Replay never calls the model or runs a tool.

<hb-workbench lesson="prose">
</hb-workbench>

`useChat` owns the conversation. `ProseRenderer` formats the assistant’s text as it arrives. The application supplies a fixed plan through the browser’s `readContext` tool. The reply leaves that plan unchanged.

## Run the workbench

Choose **Live** to try a new conversation, or [run the workbench on your machine](/docs/react/start/workbench#run-the-example). On mobile, open the full workbench with **↗** to use Live.

## Follow the reply

1. In the first recorded turn, watch the heading appear before the list is complete.
2. Select the numbered footnote to see the reference URL without leaving the workbench.
3. Choose **Turn 2** and press **Replay** to see the shorter explanation. Open **Source** to follow the React code as each step plays.

In **Live**, press **Send** to submit the sample prompt or your own question to `/api/workbench/prose`. Once the reply finishes, choose **Follow-up**, then **Send**.

## Give a reference a clear meaning

The example supplies this public source directly:

<hb-code-example header="runtime/workbench-recipes.ts">

```ts
export const workbenchMarkdownSource = 'https://hashbrown.dev';
```

</hb-code-example>

The citation does not verify the explanation or prove that the model retrieved the page. It demonstrates a reference rendered from the supplied Markdown. An unresolved marker has no usable source URL yet and cannot open source details.

The click handler records the renderer's actual citation ID, number, URL, and originating message. It does not guess references from the raw text. During replay, citation handlers cannot navigate or change live state.

## Finalize parsing separately from success

`isComplete` tells Prose that the current text has ended. It does not mean the answer succeeded. Finalize a stopped or failed partial reply too, and report the request outcome separately.

In **Live**, choose **Stop** to cancel a request and keep the partial explanation visible. To retry, enter the prompt again and press **Send**.

To examine individual chunks, open **Inspect**, choose **Raw events and inspector**, then turn on **Raw events** in the player. The AG-UI transport carries each chunk of Markdown inside a JSON event.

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

## Read the checked example

The [workbench guide](/docs/react/start/workbench) explains setup, conversation lifetime, and playback. The framework client uses the real SDK renderer for both live text and captured history.

- [Framework client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/react/src/ProseWorkbench.tsx).
- [Shared recipe contracts](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-recipes.ts).
- [Renderer API](/api/react/ProseRendererProps) and [exposeMarkdown](/api/react/exposeMarkdown).

When upgrading to 0.9.0, see the [prose rename guide](/docs/react/migrations/prose). For older parser integrations, see [v0.6 parser migration notes](/docs/react/migrations/v0-6#prose-and-json-parser-internals). Continue with [Streaming](/docs/react/concept/streaming) for typed props and [Debugging](/docs/react/concept/debugging) for request failures.
