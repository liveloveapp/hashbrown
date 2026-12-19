---
title: 'Angular Quickstart: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Build a working chat with streaming plan cards, follow-up questions, and a retry button.'
---

# Angular Quickstart

Let's build an Angular chat that streams a checklist. I'll use it to plan a live demo. What could possibly go wrong?

<div class="quickstart-paths">
  <a href="/quickstart/angular.zip" class="cta" download>Download the Angular starter</a>
  <a href="#build-with-your-agent">Use your agent</a>
  <a href="#before-we-start">Build it yourself</a>
</div>

Watch the 15-second demo. You can run it locally without an API key.

<hb-docs-demo demo="quickstart-chat-angular">
</hb-docs-demo>

Well, there goes the Wi-Fi.

Did you notice the first checkbox? I checked it. The model didn't. In fact, the model doesn't even know there's a checkbox.

That's the part I love about generative UI. I'll write the Angular component. I'd like the model to give me a title and a couple of steps. What I do with those is up to me.

## Run the demo

Use Node.js 24.15 or newer in the 24.x line and npm. Unzip the [starter](/quickstart/angular.zip), open a terminal in the extracted folder and run these commands.

<hb-code-example header="From the unzipped folder">

```sh
cd plan-angular
npm ci
npm run demo
```

</hb-code-example>

Open [the local demo](http://127.0.0.1:4310). Press Enter or choose the **Send message** arrow. As the first plan comes in, check **Rehearse the opening**. Then send this.

<hb-code-example header="Your second message">

```text
Keep the first step. The Wi-Fi is down.
```

</hb-code-example>

You should have two cards. Only the first has a checkmark. The second suggests playing a local recording. Conveniently, I have one now.

The replay sends two fixed responses through Hashbrown. You can change the question all you want. You're getting the same answers. No API key or model charges. If you're just browsing, [inspect a recorded plan on this page](#explore-it-in-the-workbench).

Ready to ask your own question? Stop the replay with `Ctrl+C` and [connect the starter to a model](#use-a-real-model). Curious how we built this? [Start with an empty folder](#before-we-start).

## Build with your agent

Open the [extracted starter](/quickstart/angular.zip) or an empty folder in your editor. I like to have it show me where the data goes before I ask it to change anything.

<hb-code-example header="Agent prompt · Build">

```text
Build a Hashbrown 0.10.0 Angular chat that renders a checklist.
Start by inspecting this workspace. Never read .env, request an
API key or call a paid model. Don't overwrite existing work.
If the folder is empty, use the manual steps here
https://hashbrown.dev/docs/angular/start/quick
Create plan-angular and plan-server. Use placeholders only in
.env.example. Build the client and use a local fixture.
If the starter is here, read README.md and use its lockfiles.
In plan-angular, run npm ci and npm run demo.
Open the printed URL. Send the prefilled message and check step one.
Send "Keep the first step. The Wi-Fi is down."
Verify two cards, with only the original first box checked.
Trace the title and steps from exposeComponent through uiChatResource
to src/app/plan-card.ts. Show me the files and commands.
If browser access is unavailable, give me the manual checks.
Report what you actually ran and any errors. Don't commit.
```

</hb-code-example>

## Use a real model

Already downloaded the starter? Here's all that's left. If you're [writing the app yourself](#before-we-start), skip this section.

1. In a new terminal at the root of the extracted folder, run `cd plan-server` and `npm ci`.
2. Copy `.env.example` to `.env` **inside plan-server**. Set `OPENAI_API_KEY` privately. Check that your account can use `OPENAI_MODEL=gpt-4.1-mini` or choose another model with structured output. **Live requests can cost money.**
3. Run `npm start`. Leave the server running on port 3001.
4. In your original terminal, inside `plan-angular`, run `npm start`. Open the new frontend URL it prints. The scripted replay label should be gone.

[Try your own follow-up](#try-two-turns). You can skip the file-by-file walkthrough below.

## Before we start

Let's build the same chat from scratch. I'm going to use Angular 22 and standalone components, Node.js 24.15+ in the 24.x line, npm and an OpenAI key. Check `node -v` first. You'll make billable requests when you send a message.

We'll have two sibling directories. `plan-angular` owns the UI. `plan-server` owns the key. The browser posts to `/api/chat` on its own origin. The development proxy forwards that request to Express on port 3001.

Upgrading an existing app? Keep your existing entry point and providers. [Upgrade to v0.10](/docs/angular/migrations/v0-10) covers version compatibility. On 0.8.x, [upgrade to v0.9](/docs/angular/migrations/v0-9) first.

<a id="install"></a>

## Install Hashbrown

Start in an empty directory. If the CLI asks about analytics, either answer works.

<hb-code-example header="Terminal 1 · Create the app">

```sh
npx @angular/cli@22 new plan-angular --defaults --skip-git --skip-tests --package-manager npm
cd plan-angular
npm install @hashbrownai/core@0.10.0 @hashbrownai/angular@0.10.0
```

</hb-code-example>

<hb-code-example header="Terminal 1 · Create the server">

```sh
cd ..
mkdir plan-server
cd plan-server
npm init -y
npm install @hashbrownai/core@0.10.0 @hashbrownai/openai@0.10.0 openai express @ag-ui/core @ag-ui/encoder
npm install --save-dev tsx typescript @types/express @types/node
```

</hb-code-example>

You should be in `plan-server`. Add `.env` to its `.gitignore` before creating the file below. Replace the placeholder locally. Please keep this key out of your frontend, your repo and your agent's chat history.

<hb-code-example header="plan-server/.env">

```sh
OPENAI_API_KEY=replace-me
OPENAI_MODEL=gpt-4.1-mini
```

</hb-code-example>

## Create the endpoint

Create `server.ts` in `plan-server`. I'd like to start rendering as soon as we have the first step. Waiting for the whole response and calling `res.json()` would make that a little difficult.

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

The OpenAI adapter produces AG-UI events. `EventEncoder` writes each event to the open response as a server-sent event. If the browser disconnects, we cancel the provider request.

<hb-code-example header="Terminal 1 · Start Express">

```sh
npx tsx --env-file=.env server.ts
```

</hb-code-example>

Look for `Hashbrown endpoint` and port `3001`. Leave this terminal running. Opening the endpoint in a browser sends a GET. Our chat uses POST. Seeing `Cannot GET /api/chat` is fine.

**Keep this server local.** It trusts the client configuration. Before deploying, [validate requests, enforce your server policy and add authentication and limits](/docs/angular/recipes/public-endpoint).

## Write the plan card

Open `plan-angular` in a second terminal. Forget about AI for a minute. What would you pass to a component that displays a two-step plan?

<hb-code-example header="Example inputs">

```json
{
  "title": "Live demo",
  "steps": ["Rehearse the opening.", "Stream a chat on stage."]
}
```

</hb-code-example>

That'll do. Create `src/app/plan-card.ts`.

<hb-code-example header="src/app/plan-card.ts">

```ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Renders streamed steps with local checkboxes. */
@Component({
  selector: 'app-plan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<article class="checklist" aria-label="Summary card">
    <h2>{{ title() || 'Building your plan…' }}</h2>
    <ol>
      @for (step of steps(); track $index) {
        <li>
          <label><input type="checkbox" />{{ step }}</label>
        </li>
      }
    </ol>
  </article>`,
})
export class PlanCard {
  readonly title = input.required<string>();
  readonly steps = input.required<string[]>();
}
```

</hb-code-example>

Where's the `checked` property?

There isn't one. Each checkbox belongs to the browser. There's no request when I check one. The next plan gets its own set of checkboxes.

## Build the chat

Create `src/app/first-plan-app.ts`. Look for `SummaryCard` near the top and `<hb-render-message>` where we render the assistant's reply. Those are the two ends of the interesting bit.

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
  template: `<main class="planner">
    <h1>Demo day</h1>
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
      @if (chat.value().length === 0) {
        <p class="intro">What’s the plan?</p>
      }
      <ol aria-label="Conversation" aria-live="polite">
        @for (message of chat.value(); track $index) {
          @if (message.role === 'user') {
            <li class="question"><strong>You</strong> {{ message.content }}</li>
          } @else if (message.role === 'assistant') {
            <li class="answer">
              <strong>Hashbrown</strong>
              <hb-render-message [message]="message" />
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
        placeholder="What would you change?"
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
    'I’m giving a talk. Plan a live demo in two steps.',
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

1. `exposeComponent` gives our `PlanCard` the name `SummaryCard`. The model gets a description and a schema for its inputs. It never gets to supply markup or children.
2. `s.streaming.array` lets the card receive a step before the array is complete. We asked for two steps in the instructions. The array schema alone doesn't enforce a count of two.
3. @hashbrownai/angular!uiChatResource:function keeps the conversation. The draft is just the text in the input. `sendMessage` adds one user message and starts the request.
4. `<hb-render-message>` renders the registered Angular component. We render the user's words as plain text. Retry uses `resendMessages()` so we don't append the question again.

## Connect the frontend

Replace `src/main.ts` and `src/app/app.config.ts` in the new app. @hashbrownai/angular!provideHashbrown:function points the client at `/api/chat`.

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

Create `proxy.conf.json` next to `angular.json`. This is what connects the two terminals.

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

Want the same look as the video? Save [the stylesheet](/quickstart/chat.css) as `public/chat.css`. Add `<link rel="stylesheet" href="/chat.css" data-beasties-skip>` inside `<head>` in `src/index.html`. The font and artwork are included, so the demo still works when the Wi-Fi goes out.

<hb-code-example header="Terminal 2 · Start Angular">

```sh
npx ng serve --proxy-config proxy.conf.json
```

</hb-code-example>

## Try two turns

Open the URL printed by the frontend. Press Enter or choose the **Send message** arrow to send “I’m giving a talk. Plan a live demo in two steps.” Look for your message, a title and two checkboxes. The wording will vary with a live model.

Check the first step. Now send “Keep the first step. The Wi-Fi is down.” You should see a second card below the first. Try a constraint of your own. I have five minutes left and somebody would like to know if this works with a different model. Of course they would.

How did it know what I meant by “the first step”? Inspect the second `POST /api/chat` in the Network tab. You'll find the first question and the assistant's reply in `messages`. You won't find my checkmark. Refreshing the page clears this conversation.

The downloaded starter also offers **Share my result** after a live reply. It opens [the next lesson](/docs/angular/concept/ai-basics) and sends the framework and a hash of the development session to connect the stream to your docs visit. It's optional. [What we collect](/privacy).

<a id="debugging"></a>

## If the card does not appear

- **The answers never change.** Check for “Scripted replay”. Run both projects with `npm start` from the starter and switch to the frontend URL.
- **No request.** Check the browser console and the Angular entry point. An empty message or a pending response disables Send.
- **404 or connection refused.** Check the proxy file, restart the frontend and make sure Express is listening on `127.0.0.1:3001`.
- **The server exits.** Run it in `plan-server` with both values set in `.env`. Restart it after changes.
- **200 and an error.** Inspect the event stream for `RUN_ERROR`. Streaming can start before the provider checks your key. Verify the model, account access and billing.
- **Text arrives but there's no card.** Check the exact `SummaryCard` spelling, title and steps schema, and `<hb-render-message>`. An ordinary text chat won't render our card.

Fix the cause, then choose **Retry**. For a second pair of eyes, copy this and supply only the status code and event names. [More debugging help](/docs/angular/concept/debugging).

<hb-code-example header="Agent prompt · Debug">

```text
Debug my Angular Hashbrown 0.10.0 chat without reading .env,
logging prompts or calling a paid model. Check the running mode.
Trace POST /api/chat from proxy.conf.json to plan-server/server.ts.
Use only redacted status codes and event types I supply.
Check SummaryCard, its inputs, and the assistant renderer.
Identify the earliest failure and propose the smallest fix.
Test with a local fixture. Verify Retry sends one user message.
Tell me what still needs my live key. Don't commit.
```

</hb-code-example>

## Make it yours

One last thing. I'd like to see “1 of 2 done” on the first card. Should I add that to the schema?

Nope. We already have everything we need in `PlanCard`. Try it yourself or hand this to your agent.

<hb-code-example header="Agent prompt · Extend">

```text
In the Angular chat, add a completed count to each PlanCard.
Keep checkbox state local and independent per assistant reply.
Update the total when another step streams in. Leave the schema,
provider and network calls unchanged. Follow this project's style.
Test a partial card, a checked item and a second unchecked card.
Run the build. Show the diff and what passed. Don't commit.
```

</hb-code-example>

If the model needs to know which steps I checked, that's a different problem. [Expose a tool](/docs/angular/concept/functions) to read that state. If checking a box should actually do something, [add an explicit action](/docs/angular/concept/components).

## Explore it in the workbench

The [workbench](/docs/angular/start/workbench) uses a simpler, read-only card. Follow the `SummaryCard` title and steps from the recorded stream to the rendered component. You can inspect this example without a key.

<hb-workbench lesson="first-plan">
</hb-workbench>

## Keep the conversation going

[Run the checklist locally](#run-the-demo) or see how Hashbrown keeps track of [messages and turns](/docs/angular/concept/ai-basics).
