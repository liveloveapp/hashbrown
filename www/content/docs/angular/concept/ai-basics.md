---
title: 'Messages and turns: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Understand messages, turns, requests, and context in an application conversation.'
---

# Messages and turns

A conversation is a sequence of messages with roles. A user message starts a turn; the assistant’s reply answers it. The next request includes the current history, so a follow-up can refer to a name, preference, or fact established earlier.

A turn and a provider request are different units. A simple text reply may need one request. A tool-using turn may need a request to choose a tool, a handler result, and another request to produce the reply. Keep that distinction in mind when showing progress or investigating a failure.

<hb-diagram diagram="concept-conversation-turn"> </hb-diagram>

## Create a conversation

Use the endpoint and provider from the [Quickstart](/docs/angular/start/quick). Create `src/app/conversation-basics.ts`:

<hb-code-example header="src/app/conversation-basics.ts">

```ts
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { chatResource } from '@hashbrownai/angular';

/** A text conversation that keeps earlier turns in the current chat instance. */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>A conversation with context</h1>
      <label for="prompt">Your message</label>
      <input id="prompt" [value]="prompt()" (input)="onInput($event)" />
      <button
        type="button"
        [disabled]="chat.isLoading() || !prompt().trim()"
        (click)="send()"
      >
        Send message
      </button>
      @if (chat.isLoading()) {
        <p role="status">Waiting for a reply...</p>
      }
      @if (chat.error()) {
        <p role="alert">The request failed. Check your server and try again.</p>
      } @else {
        <ol aria-label="Conversation">
          @for (message of chat.value(); track $index) {
            <li>
              <strong>{{ message.role }}: </strong>
              @if (
                message.role === 'user' ||
                message.role === 'assistant' ||
                message.role === 'error'
              ) {
                {{ message.content }}
              } @else {
                Activity received
              }
            </li>
          }
        </ol>
      }
    </main>
  `,
})
export class ConversationBasics {
  protected readonly prompt = signal(
    'Call our book club Lighthouse. Suggest a classic novel for our first meeting.',
  );
  protected readonly chat = chatResource({
    system:
      'Help a reader organize a book club. Remember its name in this conversation. Keep replies concise.',
    debugName: 'onboarding',
  });

  protected onInput(event: Event): void {
    this.prompt.set((event.currentTarget as HTMLInputElement).value);
  }

  protected send(): void {
    if (!this.prompt().trim() || this.chat.isLoading()) return;
    this.chat.sendMessage({ role: 'user', content: this.prompt() });
    this.prompt.set('What did I name our club, and what should we discuss?');
  }
}
```

</hb-code-example>

In the frontend entry, import `ConversationBasics` and pass it to `bootstrapApplication()` in place of `FirstPlanApp`. Keep the same `appConfig` and `<app-root>` host.

Send the first message, then ask **What did I name our club, and what should we discuss?** The second reply should refer to Lighthouse. The wording can vary; the earlier user message is the context for that name.

## Explore it in the workbench

Press **Replay** to follow the first exchange. Select **Turn 2** and choose **Inspect** to see which messages Hashbrown sends with the next prompt. For the full trace, open **Raw events and inspector**.

<hb-workbench lesson="conversation">
</hb-workbench>

Let's give our two-step plan a name, then ask the assistant to use it in a follow-up. The second request keeps the earlier exchange in the same conversation.

This lesson uses text chat. There are no tools or generated components, so we can focus on the messages themselves.

### Inspect the two requests

Choose **Live** or [run the workbench locally](/docs/angular/start/workbench#run-the-example). On narrow screens, use **↗** to open the full workbench for Live.

Press **Send** with the first prompt. Once the reply finishes, choose **Follow-up** and press **Send**. In the raw inspector, select **Requests** and open **Raw request** for each turn to compare the envelopes.

| Value      | What to look for                                                     |
| ---------- | -------------------------------------------------------------------- |
| `messages` | The follow-up includes the earlier user message and assistant reply. |
| `threadId` | The conversation keeps the same thread identity.                     |
| `runId`    | The next run has a fresh identity.                                   |

Select a turn and step through the conversation. The chat, request, text and captured state move together. Replay makes no new request.

### A message, a turn, and a request

A **message** is one item in the conversation, with a role and content. A user message starts the work we ask the assistant to do. The assistant's streamed reply becomes another message.

A **turn** can involve more than one model request. This lesson has no tools, so each of its two user turns needs one provider request. With [tools](/docs/angular/concept/functions), the assistant may request a handler, receive its result, and make another provider request before finishing that turn.

The `system` option supplies feature guidance. It is not another user message. We'll inspect that distinction in [System instructions](/docs/angular/concept/system-instructions).

### Start another conversation

Choose **New conversation** in the workbench. It starts with no messages and makes no request until you send one. The earlier conversation remains independently selectable in the sidebar.

The current chat instance retains its messages while it lives. A page refresh does not automatically load them again. A `threadId` identifies a conversation; it is not a database or a persistence strategy.

Next, use [System instructions](/docs/angular/concept/system-instructions) to give the conversation a consistent job, then [Tool calling](/docs/angular/concept/functions) to answer with current application data.

Continue with [Message history](/docs/angular/concept/message-history) when you need to save and restore messages. That is separate from the workbench's read-only inspection timeline.
