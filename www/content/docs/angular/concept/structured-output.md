---
title: 'Structured output: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Turn model responses into typed application data for display and review.'
---

# Structured output

Structured output gives an application typed data instead of prose it must interpret. A response schema describes the fields you need. Hashbrown parses the arriving response into that shape, and your application decides how to display or use it.

Use it for extracting form values, classifying a request with explanations, or producing a proposal for review. Choose [generative UI](/docs/angular/concept/components) when the model should also choose components. A valid shape is one part of accepting a result: completion, business rules, and permission to perform a write still belong to the application.

<hb-diagram diagram="concept-structured-contract"> </hb-diagram>

## Extract a book request

Use the endpoint and client configuration from the [Quickstart](/docs/angular/start/quick). Keep `provideHashbrown` in `appConfig` and the `<app-root>` host. Import the standalone class below into `main.ts` and pass it to `bootstrapApplication()` with that same `appConfig`. The endpoint must preserve the client response schema and use a provider that supports it.

```ts
import { Component } from '@angular/core';
import { structuredChatResource } from '@hashbrownai/angular';
import { s } from '@hashbrownai/core';

const readingSchema = s.object('A request for a book', {
  title: s.string('The requested book title'),
  author: s.string('The author named by the user'),
  copies: s.integer('How many copies are requested', {
    minimum: 1,
    maximum: 20,
  }),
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
        <p>{{ message.preview?.title }} — {{ message.preview?.author }}</p>
        <p>Requested copies: {{ message.preview?.copies }}</p>
      }
    }
  `,
})
export class ReadingRequest {
  readonly chat = structuredChatResource({
    system:
      'Extract the title, author, and requested copy count from the user message.',
    schema: readingSchema,
  });
  request(): void {
    this.chat.sendMessage({
      role: 'user',
      content: 'I need two copies of Pride and Prejudice by Jane Austen.',
    });
  }
}
```

This interface displays the extracted data for review. It does not reserve books. Before adding a reservation action, require successful completion, check the finish reason and current request, validate inventory and counts, and authorize the server write.

When information is missing, let the model ask a question. Use a required property with [two tagged alternatives](/docs/angular/concept/schema#choose-a-branch-with-a-union) inside an object. A preview may change branches while the tag streams. Wait for a successful result before acting on the selected branch.

## Which value should I use?

Let's say I want to put a design review on my calendar. I'd like to see the agenda as soon as the first few words come in. My calendar needs a JavaScript `Date`. What should I save if I want to reopen this conversation tomorrow?

- `preview` is what I'd render as the response streams. A field can be missing or only partially written.
- `json` is the complete value before transforms. The start time is a string like `2026-12-17T09:00:00-08:00`. This is the value I'd keep for history.
- `result` is the value I get after validation. With `s.dateTime()`, the start time is a `Date`. I can call `toISOString()` on it.

Here's how I'd use a completion for a single request.

```ts
import { Component, signal } from '@angular/core';
import { s } from '@hashbrownai/core';
import { structuredCompletionResource } from '@hashbrownai/angular';

const meeting = s.streaming.object('Proposed meeting', {
  startsAt: s.dateTime('Start time with a UTC offset'),
  agenda: s.streaming.string('Agenda'),
});

@Component({
  selector: 'app-meeting',
  template: `
    <p>{{ completion.preview()?.agenda }}</p>
    @if (completion.result(); as meeting) {
      <time>{{ meeting.startsAt.toISOString() }}</time>
    }
    @if (completion.validation().status === 'invalid') {
      <p>Check the meeting details.</p>
    }
  `,
})
export class Meeting {
  readonly request = signal(
    'Design review on December 17, 2026 at 9 am Pacific.',
  );
  readonly completion = structuredCompletionResource({
    input: this.request,
    system: 'Extract the meeting time and agenda.',
    schema: meeting,
  });
}
```

Read `chat.preview()` and `chat.result()` for the current turn. Switching from 0.9? Use `completion.preview()` for the draft. The completion resource's `value()` now returns the validated result or `null`. Call `hasValue()` to distinguish a valid `null` from a missing answer. The chat resource's `value()` still returns the transcript.

Structured chat exposes the same three values on each assistant message. Replace reads of `message.content` on those messages with `message.preview`, `message.json` or `message.result`. User messages still have `content`. The chat's top-level values follow the latest answer in the current turn. Tool calls and subagent messages don't replace it.

### What if validation fails?

Read `completion.validation()`. Its status starts at `idle`, moves to `validating` while checks run and ends at `valid` or `invalid`. Check `issues` on an invalid answer. You can still show the preview and inspect any complete JSON. A malformed response might never produce `json`. An unexpected exception goes to `error`. A stopped or truncated response can leave a preview on screen without a result. Check for `valid` before acting, especially when `false`, `0` or `null` is a good answer.

### Reopen a conversation

Yesterday, 9 a.m. was open. This morning someone else booked it. When I reopen the conversation, I want to see the time we discussed. I'll check the calendar again when I select the meeting.

In a structured chat, save the assistant's `json` and ID. Here's a completed answer I can pass to the chat's initial `messages` or to `setMessages()`.

```ts
chat.setMessages([
  {
    role: 'assistant',
    id: 'review',
    toolCalls: [],
    content: {
      startsAt: '2026-12-17T09:00:00-08:00',
      agenda: 'Design review',
    },
  },
]);
```

With the `meeting` schema above, `s.dateTime()` rebuilds the `Date` locally. The saved timestamp keeps its original offset. If I add a custom calendar check, I still get `json` and `preview`. Validation stays `idle` and `result` stays `undefined` until I ask Hashbrown to check the meeting.

```ts
await chat.validateMessage('review');
```

Read the selected assistant's `validation` in `chat.value()` on the next update. An invalid answer has `issues`. If the calendar request throws, the promise rejects and I can offer a retry. Checking an older answer leaves the current answer in place. Two calls for the same message and schema share a pending check. If the schema is a signal, the resource reads its current value when you call `restoreConversation()` or `validateMessage()`.

For a [saved conversation](/docs/angular/concept/message-history) from your server, capture `chat.recovery().revision` before the lookup. Pass it as `expectedRevision` to `chat.restoreConversation(snapshot, { expectedRevision })`. This method takes native AG-UI messages with serialized content. It rejects stale revisions before running custom checks. A pending browser call stays paused, even when you recheck an earlier answer.

Only completed answers qualify. A cancelled turn, a diagnostic or a tool announcement can't be revalidated. Neither restoration nor `validateMessage()` sends a model request or runs a tool. Take care with `setMessages()`, which can start a request if the last message is a user or tool message. Use `reload()` when you want another model response.

## Explore it in the workbench

For the same [two-step plan](/docs/angular/start/workbench), `structuredChatResource()` returns a title and steps. The application chooses the layout. With [generative UI](/docs/angular/concept/components), the model also selects an exposed component such as `SummaryCard`.

<hb-workbench lesson="structured-output">
</hb-workbench>

### Describe the plan

The shared schema describes a title and a streaming array of step strings. Both frameworks and the server use this same contract.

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

`s.streaming.array` lets resolved steps appear before the whole response finishes. It does not mean the plan is ready to accept. The workbench also checks application rules: a nonempty title of at most 120 characters and exactly two nonempty steps, each at most 200 characters.

### Request typed data

The checked Angular client uses `structuredChatResource()` with the plan schema, the same read-only `readContext` tool, and the capturing transport:

<hb-code-example header="angular/src/app/structured-workbench.ts" moment="parsed-output-1">

```ts
  readonly chat = structuredChatResource({
    system: workbenchStructuredSystem,
    schema: getWorkbenchPlanSchema(
      getWorkbenchLesson(window.location.search).id,
    ),
    transport: createWorkbenchTransport(
      this.store,
      undefined,
      getWorkbenchLesson(window.location.search).endpoint,
    ),
    tools: [
      createTool({
        name: 'readContext',
        description:
          'Read the accepted application plan and revision without changing state.',
        handler: async () => {
          const result = this.store.getSnapshot().application;
          this.store.record('tool', { name: 'readContext', result });
          return result;
        },
      }),
    ],
  });
```

</hb-code-example>

The card renders `message.preview` from the latest assistant message. A step can appear while the model is still writing the plan. If you're [upgrading from 0.9](/docs/angular/migrations/v0-10), check where you used to read `content`. Use `message.json` for history and `message.result` for the validated answer.

[Read the checked Angular implementation](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/structured-workbench.ts). It includes the rendered card, captured origins, cancellation, and explicit acceptance.

### Accepting a completed plan

The preview can contain both steps while the application still has no saved plan. After successful completion, the acceptance handler rechecks the document, current turn, and revision before copying validated fields into application state.

A follow-up reads the accepted plan through `readContext`. The revised proposal requires its own approval.

### Check library-specific rules

If your library supports both Standard JSON Schema and Standard Schema, pass its schema directly. Hashbrown describes the input to the model and runs the library's validator on the completed answer. To control streaming, pass a Skillet `schema` and a separate `validator`. See [Using Zod](/docs/angular/recipes/using-zod) and [Using ArkType](/docs/angular/recipes/using-arktype).

### Keep the response schema intact

Hashbrown sends the schema in `RunAgentInput.forwardedProps.hashbrown.responseSchema`. The [provider adapter](/docs/angular/start/platforms) uses that schema, while the client parses the stream into a typed preview. Hashbrown does not add an `output` tool to request structured output.

The local workbench endpoint pins its own schema for each lesson. If you customize your endpoint, preserve the schema your feature needs. The [secured text-only endpoint](/docs/angular/recipes/public-endpoint) deliberately removes browser-supplied schemas as part of its different policy.

### Next steps

Use [Streaming](/docs/angular/concept/streaming) to explore the streaming markers, then [Natural language forms](/docs/angular/recipes/natural-language-to-structured-data) to connect typed data to a form. See [Skillet schemas](/docs/angular/concept/schema) for supported schema inputs and constraints, or [Tools](/docs/angular/concept/functions) to follow the plan’s context read.
