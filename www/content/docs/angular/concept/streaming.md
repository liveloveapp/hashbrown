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
        <p>{{ message.preview?.introduction }}</p>
        <ul>
          @for (title of message.preview?.titles ?? []; track $index) {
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

## Count lines as they arrive

Let's say I'm displaying a line count while the model writes a note. I could split the entire note every time a character arrives. All I really need to do is count the new line breaks.

```ts
import { s } from '@hashbrownai/core';

export const note = s.custom({
  schema: s.streaming.string('A note with one thought per line'),
  stream: {
    initial: () => 0,
    update: (breaks, { delta }) => breaks + delta.split('\n').length - 1,
    preview: (breaks) => breaks + 1,
  },
  transform: (text) => text.trim(),
  restore: 'automatic',
});
```

Suppose I receive `First`, followed by a newline and `Second`. My preview goes from `1` to `2`. I'm counting lines in an editor, so a trailing newline starts an empty line. The JSON is still a string. The transform receives the complete text, including any whitespace.

Use `stream` with `s.streaming.string()`. Each occurrence gets its own state. `update` receives only the new, decoded text in `delta`. An optional `finish` can flush any remaining state when the string closes. Keep these callbacks synchronous and pure. For a preview you can compute from the current value alone, use [`preview` on the schema](/docs/angular/concept/schema#customize-a-field) in place of `stream`.

## Explore it in the workbench

The title of a [two-step plan](/docs/angular/start/workbench) can appear before the string is complete. Each step appears when its string resolves. The [structured output](/docs/angular/concept/structured-output) schema determines which partial values reach the application.

<hb-workbench lesson="streaming">
</hb-workbench>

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

| Moment                               | Preview                  | Application state                  |
| ------------------------------------ | ------------------------ | ---------------------------------- |
| Waiting for output                   | No new plan              | Unchanged.                         |
| Title string is arriving             | Partial title            | Accept plan remains disabled.      |
| Step strings resolve                 | Resolved steps appear    | Still unchanged during generation. |
| Successful completion and validation | Reviewable two-step plan | Accept plan becomes available.     |
| Explicit acceptance                  | The same plan            | Revision advances from 0 to 1.     |

Provider chunk sizes and timing vary. A single chunk may resolve several fields. On a follow-up, the browser tool reads the accepted plan while the revised preview streams separately.

### Keep previews separate from writes

A resolved field is useful feedback, but it does not prove that the document is complete or that the run will succeed. The application checks a nonempty title, exactly two bounded steps, the current turn and revision, and successful completion before accepting.

Stop invalidates acceptance immediately. A failed, cancelled, truncated, or stale response cannot replace the accepted plan. Stopping a client request does not undo work a server or tool has already performed.

### Pick a streaming boundary deliberately

Use streaming strings for text that is useful while it grows. Use streaming arrays for collections that can appear progressively. Use streaming objects when the interface can handle fields becoming available separately. An ordinary object can resolve once its required field values are present, even before its closing brace; that is still a preview of the full document.

For a finite local source without a provider, use the [JSON Parser](/docs/angular/recipes/json-parser) recipe. For a form, continue with [Natural language forms](/docs/angular/recipes/natural-language-to-structured-data).

Read the [checked Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/structured-workbench.ts), or return to [Skillet schemas](/docs/angular/concept/schema) and [Exposing components](/docs/angular/concept/components).
