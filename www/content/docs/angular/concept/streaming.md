---
title: 'Streaming: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Render useful typed previews while output arrives and keep completion explicit.'
---

# Streaming

Streaming lets an interface show useful output while the response is still arriving. There are two boundaries to think about: the provider sends text chunks, and Hashbrown resolves values from those chunks according to your schema. A network chunk is rarely a complete JSON document.

Use streaming strings for growing text and streaming arrays for lists whose completed items are useful early. Keep a stable layout for missing values and label the result as a preview. A visible field can still belong to a run that later fails, stops, or reaches an output limit; rendering it must not commit a business action.

<hb-diagram diagram="concept-streaming-boundaries"> </hb-diagram>

## Show a growing reading list

Use the endpoint and client configuration from the [Quickstart](/docs/angular/start/quick). Keep `provideHashbrown` in `appConfig` and the `<app-root>` host. Import the standalone class below into `main.ts` and pass it to `bootstrapApplication()` with that same `appConfig`. The endpoint must preserve the client response schema and use a provider that supports it.

```ts
import { Component } from '@angular/core';
import { structuredChatResource } from '@hashbrownai/angular';
import { s } from '@hashbrownai/core';

const readingSchema = s.object('A reading list', {
  introduction: s.streaming.string('A short explanation of this list'),
  titles: s.streaming.array(
    'Recommended book titles',
    s.string('One complete title'),
  ),
});

@Component({
  selector: 'app-root',
  template: `
    <button type="button" [disabled]="chat.isLoading()" (click)="request()">
      Generate
    </button>
    @if (chat.isLoading()) {
      <p role="status">Preview — still generating</p>
    }
    @if (chat.error()) {
      <p role="alert">The request failed.</p>
    }
    @for (message of chat.value(); track $index) {
      @if (message.role === 'assistant') {
        <p>{{ message.content?.introduction }}</p>
        <ul>
          @for (title of message.content?.titles ?? []; track $index) {
            <li>{{ title }}</li>
          }
        </ul>
      }
    }
  `,
})
export class ReadingRequest {
  readonly chat = structuredChatResource({
    system: 'Recommend three classic novels. Return the reading list schema.',
    schema: readingSchema,
  });
  request(): void {
    this.chat.sendMessage({
      role: 'user',
      content: 'Suggest classics for a new book club.',
    });
  }
}
```

The introduction can grow before its closing quote. The array publishes resolved title strings as they become available. The UI renders a preview directly from typed messages, without parsing individual network chunks.

Provider chunk sizes vary. Several fields may resolve together. Use ordinary strings when incomplete text is unhelpful, and avoid triggering effects or writes simply because a field appeared. See [Skillet schemas](/docs/angular/concept/schema) for other streaming boundaries.

## Explore it in the workbench

Press **Replay** to watch the title grow before the first step resolves. Use **Inspect** to see which fields are available at each point. For the full trace, open **Raw events and inspector**.

<hb-workbench lesson="streaming">
</hb-workbench>

We do not need to wait for the whole two-step plan before showing useful feedback. Let’s stream the title, then show steps as their values resolve. We’ll keep **Accept plan** disabled until the response finishes successfully.

I use the same conversation in [Structured output](/docs/angular/concept/structured-output). Here, we’ll slow down and follow the boundary between raw text, parsed values, and application state.

### Run the workbench

Choose **Live** to try it yourself, or [run the workbench on your machine](/docs/angular/start/workbench#run-the-example). On narrow screens, open the full workbench with **↗** for Live.

### Choose what can appear early

The streaming lesson uses this shared response schema:

<hb-code-example header="runtime/workbench.ts" moment="streaming-json-1">

```ts
export const workbenchStreamingPlanSchema = s.object(
  'A two-step plan proposal',
  {
    title: s.streaming.string('A concise plan title'),
    steps: s.streaming.array(
      'Exactly two concise steps',
      s.string('A clear action'),
    ),
  },
);
```

</hb-code-example>

The title uses `s.streaming.string`, so the interface can display it before its closing quote arrives. The steps use `s.streaming.array` around ordinary strings. Each step can appear once its string value resolves; it does not need to wait for the entire array.

`structuredChatResource()` parses the incoming response with this schema. Our component renders typed content as it changes. We do not call `JSON.parse()` on each network chunk.

### Follow one response

Choose **Inspect** to follow the partial plan. In the raw inspector, **JSON** shows the response and **Typed plan** lists the values the SDK has resolved.

| Moment                               | Preview                  | Application state                  |
| ------------------------------------ | ------------------------ | ---------------------------------- |
| Waiting for output                   | No new plan              | Unchanged.                         |
| Title string is arriving             | Partial title            | Accept plan remains disabled.      |
| Step strings resolve                 | Resolved steps appear    | Still unchanged during generation. |
| Successful completion and validation | Reviewable two-step plan | Accept plan becomes available.     |
| Explicit acceptance                  | The same plan            | Revision advances from 0 to 1.     |

Provider chunk sizes and timing vary. Several values may arrive together. The replay uses real Angular SDK requests and OpenAI output, with unchanged provider events paced at 20 ms for filming and footage slowed to half speed for readability. It does not script provider output; the normal host adds no event delay.

### Follow the second turn

Accept the first plan, choose **Follow-up**, and send “Make the second step shorter.” The browser tool reads the accepted plan before the model proposes a revision. The first step stays the same; the second becomes shorter.

Step back through the title, resolved steps and acceptance. Choose **Raw events** in the raw inspector to see every frame. Replay cannot call a model, run a tool or accept a plan.

### Keep previews separate from writes

A resolved field is useful feedback, but it does not prove that the document is complete or that the run will succeed. The application checks a nonempty title, exactly two bounded steps, the current turn and revision, and successful completion before accepting.

Stop invalidates acceptance immediately. A failed, cancelled, truncated, or stale response cannot replace the accepted plan. Stopping a client request does not undo work a server or tool has already performed.

### Pick a streaming boundary deliberately

Use streaming strings for text that is useful while it grows. Use streaming arrays for collections that can appear progressively. Use streaming objects when the interface can handle fields becoming available separately. An ordinary object can resolve once its required field values are present, even before its closing brace; that is still a preview of the full document.

For a finite local source without a provider, use the [JSON Parser](/docs/angular/recipes/json-parser) recipe. For a form, continue with [Natural language forms](/docs/angular/recipes/natural-language-to-structured-data).

Read the [checked Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/structured-workbench.ts), or return to [Skillet schemas](/docs/angular/concept/schema) and [Exposing components](/docs/angular/concept/components).
