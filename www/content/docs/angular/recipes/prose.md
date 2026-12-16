---
title: 'Prose in Angular: Streaming Markdown'
meta:
  - name: description
    content: 'Render streaming Markdown, resolve footnote citations, and distinguish parser completion from request success.'
---

# Prose in Angular

Streaming Markdown turns a growing assistant string into readable headings, lists, links, and citations. Use it when the answer is prose and the reader benefits from seeing it before the request finishes. The conversation API owns messages and cancellation; the renderer owns formatting.

Let’s build a help panel that explains a returns policy. We will render the original assistant text as it grows, and finish parsing when the request stops, including a stopped or failed partial answer.

<hb-diagram diagram="recipe-markdown-finalization"> </hb-diagram>

## Render a help reply

Start with the [Angular Quickstart](/docs/angular/start/quick). The following frontend example uses its configured Hashbrown provider and same-origin `/api/chat` endpoint. Keep the provider key and model configuration on the server. Create resources in an Angular injection context; the component below supplies one.

```ts
import { Component } from '@angular/core';
import { chatResource, Prose } from '@hashbrownai/angular';

@Component({
  selector: 'app-returns-help',
  imports: [Prose],
  template: `
    <button [disabled]="chat.isLoading()" (click)="explain()">
      Explain the policy
    </button>
    @if (chat.error()) {
      <p role="alert">The reply could not finish. Try again.</p>
    } @else {
      @for (message of chat.value(); track $index) {
        @if (
          message.role === 'assistant' && typeof message.content === 'string'
        ) {
          <hb-prose [text]="message.content" [isComplete]="!chat.isLoading()" />
        }
      }
    }
    <button [disabled]="!chat.isLoading()" (click)="chat.stop()">Stop</button>
  `,
})
export class ReturnsHelp {
  readonly chat = chatResource({
    system:
      'Explain this public returns policy in Markdown: unused items may be returned within 30 days with a receipt.',
  });
  explain() {
    this.chat.sendMessage({
      role: 'user',
      content: 'What do I need to return an item?',
    });
  }
}
```

The fixed prompt keeps this screen small. Replace it with a labelled composer for an open conversation. `isComplete` finalizes Markdown parsing; it does not report request success. Keep failure and cancellation visible separately. If you add citations, use the renderer’s citation event and resolved URL rather than guessing references from the source string. A rendered citation does not prove retrieval or factual accuracy.

## Explore it in the workbench

The browser’s `readContext` tool supplies a [two-step plan](/docs/angular/start/workbench) to `/api/workbench/prose`. The response streams Markdown through AG-UI events. Prose can render a heading before the list is complete and resolve a footnote when its URL arrives.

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

The checked client connects the lesson to the real SDK:

<hb-code-example header="angular/src/app/prose-workbench.ts" moment="parsed-text-1">

```html
<hb-prose
  [text]="
                message.recipe?.kind === 'text'
                  ? message.recipe.markdown
                  : message.content
              "
  [isComplete]="complete(message.id)"
  [caret]="busy(message.id)"
  (linkClick)="$event.mouseEvent.preventDefault()"
  (citationClick)="inspect($event, message.id)"
/>
```

</hb-code-example>

## Implementation

- [Framework client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/prose-workbench.ts).
- [Shared recipe contracts](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-recipes.ts).
- [Renderer API](/api/angular/Prose) and [exposeMarkdown](/api/angular/exposeMarkdown).

When upgrading to 0.9.0, see the [prose rename guide](/docs/angular/migrations/prose). For older parser integrations, see [v0.6 parser migration notes](/docs/angular/migrations/v0-6#prose-and-json-parser-internals). Continue with [Streaming](/docs/angular/concept/streaming) for typed props and [Debugging](/docs/angular/concept/debugging) for request failures.
