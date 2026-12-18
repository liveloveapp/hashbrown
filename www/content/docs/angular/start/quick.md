---
title: 'Angular Quickstart: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Build a working chat with streaming plan cards, follow-up questions, and a retry button.'
---

# Angular Quickstart

Let's build a chat that helps you plan a project. Ask for a two-step plan, then change your mind about step two. Each reply streams into a card you wrote, and the original plan stays in the conversation.

Generative UI means the model selects a component you expose and supplies schema-shaped values for its props. It does not write the component implementation.

<hb-diagram diagram="request-boundary"> </hb-diagram>

Upgrading an existing app? Start with [Upgrade to v0.10](/docs/angular/migrations/v0-10) for supported versions and breaking changes. If you’re on 0.8.x, [upgrade to v0.9](/docs/angular/migrations/v0-9) first.

## Before we start

Use Node.js 24.15 or later in the 24.x line, npm, and an OpenAI API key with access to a model that supports structured output. We'll use `gpt-4.1-mini`. The two prompts below make billable API calls.

Start in an empty directory. If you already have an Angular 22.1.1 or later 22.x standalone app, skip the scaffold and open that project instead.

```sh
npx @angular/cli@22 new plan-angular --defaults --skip-git --skip-tests --package-manager npm
cd plan-angular
```

We'll run the frontend and a small Express server. The browser calls `/api/chat` on its own origin; a development proxy forwards the request to Express on port 3001. Keep the key and model on the server.

<a id="install"></a>

## Install Hashbrown

In the frontend project, install the SDK. Use the same Hashbrown version in both projects. These examples use 0.10.0.

```sh
npm install @hashbrownai/core@0.10.0 @hashbrownai/angular@0.10.0
```

Create a sibling directory for the server, outside the frontend source:

```sh
cd ..
mkdir plan-server
cd plan-server
npm init -y
echo .env >> .gitignore
npm install @hashbrownai/core@0.10.0 @hashbrownai/openai@0.10.0 openai express @ag-ui/core @ag-ui/encoder
npm install --save-dev tsx typescript @types/express @types/node
```

Create `plan-server/.env` next to its `package.json`. Replace the key placeholder and use a model available to your account.

```sh
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4.1-mini
```

## Create the endpoint

Create `server.ts` in `plan-server`:

<hb-code-example header="server.ts">

```ts
import type { RunAgentInput } from '@ag-ui/core';
import { EventEncoder } from '@ag-ui/encoder';
import { HashbrownOpenAI } from '@hashbrownai/openai';
import express from 'express';

const apiKey = process.env['OPENAI_API_KEY'];
const model = process.env['OPENAI_MODEL'];
if (!apiKey || !model)
  throw new Error('Set OPENAI_API_KEY and OPENAI_MODEL in .env');

const app = express();
app.use(express.json({ limit: '1mb' }));

app.post('/api/chat', async (req, res) => {
  const controller = new AbortController();
  res.once('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  const encoder = new EventEncoder();
  res.setHeader('Content-Type', encoder.getContentType());
  res.setHeader('Cache-Control', 'no-cache, no-store');

  try {
    const stream = HashbrownOpenAI.stream.text({
      apiKey,
      model,
      input: req.body as RunAgentInput,
      signal: controller.signal,
    });
    for await (const event of stream) {
      if (controller.signal.aborted) break;
      res.write(encoder.encodeSSE(event));
    }
    res.end();
  } catch {
    if (!res.headersSent) res.status(500).end('Could not start the response');
    else res.destroy();
  }
});

app.listen(3001, '127.0.0.1', () => {
  console.log('Hashbrown endpoint: http://127.0.0.1:3001/api/chat');
});
```

</hb-code-example>

The adapter maps the request to OpenAI and returns AG-UI (Agent–User Interaction Protocol) events. These events describe the run and its arriving content. `EventEncoder` writes them as a server-sent event (SSE) stream over the open HTTP response. A disconnected browser cancels the provider request.

Start the endpoint:

```sh
npx tsx --env-file=.env server.ts
```

Leave this terminal running. You should see `Hashbrown endpoint: http://127.0.0.1:3001/api/chat`. Opening that URL in a browser sends a GET request. The chat sends a POST.

This endpoint is for local development. It forwards the client's feature configuration. The workbench pins its public lesson policy on the server. We'll cover that distinction in [System instructions](/docs/angular/concept/system-instructions). Before publishing an endpoint, add request validation, authentication, authorization, and usage limits; see [Securing a public endpoint](/docs/angular/recipes/public-endpoint).

## Write the plan card

Open a second terminal in `plan-angular` and create `src/app/plan-card.ts`:

<hb-code-example header="src/app/plan-card.ts">

```ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Presents validated streaming plan fields, with an optional application-owned footer. */
@Component({
  selector: 'app-plan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<article class="wb-summary" aria-label="Summary card">
    <h2>{{ title() || 'Building your plan…' }}</h2>
    <ol>
      @for (step of steps(); track $index) {
        <li>{{ step }}</li>
      }
    </ol>
    <ng-content />
  </article>`,
})
export class PlanCard {
  readonly title = input.required<string>();
  readonly steps = input.required<string[]>();
}
```

</hb-code-example>

The card receives a title and an ordered list of steps. Those bindings render ordinary text. Its optional footer belongs to the application. Later lessons use the footer for an acceptance action; the first-plan example supplies no footer.

## Build the chat

Create `src/app/first-plan-app.ts`:

<hb-code-example header="src/app/first-plan-app.ts">

```ts
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { s } from '@hashbrownai/core';
import {
  exposeComponent,
  RenderMessageComponent,
  uiChatResource,
} from '@hashbrownai/angular';
import { PlanCard } from './plan-card';

/** The only UI the model may render: validated title and streaming steps. */
export const firstPlanComponents = [
  exposeComponent(PlanCard, {
    name: 'SummaryCard',
    description: 'Show a concise two-step plan as a preview.',
    input: {
      title: s.string('A concise plan title'),
      steps: s.streaming.array(
        'The ordered plan steps',
        s.string('A concise action'),
      ),
    },
    children: false,
  }),
];

/** Keeps the draft in a signal and the conversation in Hashbrown. */
@Component({
  selector: 'app-root',
  imports: [RenderMessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main>
    <h1>Plan a project</h1>
    @if (chat.error()) {
      <p role="alert">
        Check the server and model settings.
        <button
          type="button"
          [disabled]="chat.isLoading()"
          (click)="chat.resendMessages()"
        >
          Retry
        </button>
      </p>
    } @else {
      <ol aria-label="Conversation">
        @for (message of chat.value(); track $index) {
          @if (message.role === 'user') {
            <li><strong>You</strong> {{ message.content }}</li>
          } @else if (message.role === 'assistant') {
            <li>
              <strong>Assistant</strong
              ><hb-render-message [message]="message" />
            </li>
          }
        }
      </ol>
    }
    @if (chat.isLoading()) {
      <p role="status">Creating your plan…</p>
    }
    <form (submit)="$event.preventDefault(); send()">
      <label for="prompt">Your message</label>
      <input
        id="prompt"
        #prompt
        [value]="draft()"
        (input)="draft.set(prompt.value)"
      />
      <button type="submit" [disabled]="chat.isLoading() || !draft().trim()">
        Send message
      </button>
    </form>
  </main>`,
})
export class FirstPlanApp {
  protected readonly draft = signal(
    'Create a two-step plan for a trusted UI demo.',
  );
  protected readonly chat = uiChatResource({
    system:
      'Help the user make and revise a two-step plan. For each message, render exactly one SummaryCard with a short title and two concise steps. Use the conversation to preserve any steps the user wants to keep.',
    components: firstPlanComponents,
  });

  protected send(): void {
    const content = this.draft().trim();
    if (!content || this.chat.isLoading()) return;
    this.chat.sendMessage({ role: 'user', content });
    this.draft.set('');
  }
}
```

</hb-code-example>

Let's break this down:

1. `exposeComponent()` registers our `PlanCard` with the model-facing name `SummaryCard`.
2. The schema allows a title and streaming steps. It does not expose the footer or arbitrary children.
3. @hashbrownai/angular!uiChatResource:function creates the conversation. Sending a user message starts the request.
4. `hb-render-message` renders our component from the generated props.

The draft holds only the text you are editing. Each submit calls `sendMessage()` once and clears the draft. Hashbrown keeps the messages in memory, so the next request includes the earlier turns. Refreshing the page starts a new conversation. `resendMessages()` retries the current history without adding another copy of your prompt.

The model supplies values for the contract we exposed. Our component supplies the markup. Rendering the card does not save the plan, record a video, or run either step.

## Connect the frontend

Use @hashbrownai/angular!provideHashbrown:function to connect the app to its endpoint.

Replace the contents of `src/main.ts` and `src/app/app.config.ts` in the fresh app. If your app already has providers, keep them and add `provideHashbrown` to the list.

<hb-code-example header="src/main.ts">

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { FirstPlanApp } from './app/first-plan-app';
import { appConfig } from './app/app.config';

bootstrapApplication(FirstPlanApp, appConfig).catch(console.error);
```

</hb-code-example>

<hb-code-example header="src/app/app.config.ts">

```ts
import {
  type ApplicationConfig,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideHashbrown } from '@hashbrownai/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideHashbrown({ baseUrl: '/api/chat' }),
  ],
};
```

</hb-code-example>

Keep `<app-root></app-root>` in `src/index.html`. The provider points the resource at `/api/chat`.

Create `proxy.conf.json` next to `angular.json`. The proxy forwards the chat request to Express.

<hb-code-example header="proxy.conf.json">

```json
{
  "/api/**": {
    "target": "http://127.0.0.1:3001",
    "secure": false
  }
}
```

</hb-code-example>

Start the frontend from `plan-angular` in this second terminal.

```sh
npx ng serve --proxy-config proxy.conf.json
```

## Try two turns

1. Open the URL printed by the dev server and choose **Send message**. The starter prompt is editable. You should see your message followed by a card with a title and two steps.
2. Type **Keep the first step and replace the second with a rehearsal.** Press Enter.
3. Compare the cards. The second answer should use the first plan as context. Both messages and both replies stay on screen.

Curious how it remembered the plan? Open **Network** in your browser's developer tools and inspect the second `POST /api/chat`. Its `messages` include the earlier user message and assistant reply. The Express server doesn't store a conversation.

<a id="debugging"></a>

## If the card does not appear

- **The request returns 404:** check `/api/chat` and restart the frontend after changing its proxy.
- **The server cannot start:** check that `.env` is in `plan-server` and both values are set.
- **The request returns 200 but the chat shows an error:** look for `RUN_ERROR` in the event stream. The endpoint can start streaming before OpenAI checks your key. Check model access and billing, then restart the server after changing `.env`.
- **A response arrives without a card:** compare the exposed `SummaryCard` name, prop schema, and UI renderer. A text-chat response uses a different renderer.

After fixing the cause, choose **Retry**. Continue with [Debugging](/docs/angular/concept/debugging) when you need to inspect the request.

## Explore it in the workbench

The [two-step plan](/docs/angular/start/workbench) uses the same `PlanCard` registered as `SummaryCard`. The model supplies the title and steps. Rendering the preview calls no tools and saves no application data.

<hb-workbench lesson="first-plan">
</hb-workbench>

## Keep the conversation going

Next, follow a second request in [Messages and turns](/docs/angular/concept/ai-basics). Then use [Exposing components](/docs/angular/concept/components) to add an explicit acceptance action and [Tool calling](/docs/angular/concept/functions) to read application state.
