---
title: 'Threadplane Chat: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Connect Threadplane Angular chat to an existing Hashbrown AG-UI server with provideAgent, injectAgent, and ChatComponent.'
---

# Chat with Threadplane

<hb-docs-demo demo="canonical-workbench-threadplane-angular">
</hb-docs-demo>

A chat screen needs a transcript, a composer, and controls for an active response. Threadplane supplies those presentation pieces. Use it when you want a composed chat experience and want to keep model policy and credentials in your Hashbrown server.

Angular uses Threadplane’s AG-UI agent runtime, rather than a Hashbrown chat resource. The two integrations have different runtime and installation requirements. Follow the matching framework instructions below.

Threadplane owns the Angular chat screen and its AG-UI frontend runtime. Hashbrown streams the response from our server. If you're replacing a `chatResource` screen, start with the [migration checklist](/docs/angular/migrations/threadplane).

<hb-diagram diagram="recipe-threadplane-angular"> </hb-diagram>

## Before we start

Start with the [Quickstart server](/docs/angular/start/quick) and an Angular application. This walkthrough’s installed build uses **Angular 22.1.1** and **Threadplane chat and AG-UI 0.3.3**. The packages support Angular 20–22; satisfy the peer dependencies for the version you choose. Hashbrown's text adapter accepts the standard AG-UI run input and streams AG-UI events, which Threadplane's adapter can consume.

Keep the provider API key and model on the server. Continue using the same-origin `/api/chat` path and the Quickstart development proxy to `http://127.0.0.1:3001`.

This frontend will use Threadplane's AG-UI runtime. It doesn't create a Hashbrown `chatResource`. Other parts of the application can keep using Hashbrown resources independently.

## Install the chat and AG-UI adapter

In your Angular frontend project, install:

```sh
npm install @threadplane/chat@0.3.3 @threadplane/ag-ui@0.3.3 @ag-ui/client@1.0.2 @ag-ui/core@1.0.2 marked@^16.0.0
```

`marked` is the chat renderer's Markdown parser peer. Keep the Threadplane packages on matching versions and satisfy the peer dependencies reported by npm. This example follows the [Threadplane AG-UI adapter](https://github.com/cacheplane/threadplane/tree/2c7f01fa958441f3ed94e2559987217be284e94a/libs/ag-ui) and [chat composition](https://github.com/cacheplane/threadplane/tree/2c7f01fa958441f3ed94e2559987217be284e94a/libs/chat) APIs.

Add a theme to your global stylesheet:

<hb-code-example header="src/styles.css">

```css
@import '@threadplane/chat/themes/default-light.css';
```

</hb-code-example>

## Create the chat screen

Create `src/app/threadplane-chat.ts`. `provideAgent` creates an AG-UI HTTP agent for `/api/chat`; `injectAgent` returns that agent to the component. `ChatComponent` supplies the transcript, composer, and active-run controls.

<hb-expander title="Complete src/app/threadplane-chat.ts">

<hb-code-example header="src/app/threadplane-chat.ts">

```ts
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { injectAgent, provideAgent } from '@threadplane/ag-ui';
import { ChatComponent } from '@threadplane/chat';

/** Hosts a Threadplane conversation backed by the Hashbrown server. */
@Component({
  selector: 'app-threadplane-chat',
  imports: [ChatComponent],
  providers: [provideAgent({ url: '/api/chat' })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>A plan, built together</h1>
      <chat [agent]="agent" />
    </main>
  `,
  styles: `
    :host {
      display: block;
    }
    chat {
      height: min(42rem, 85dvh);
    }
  `,
})
export class ThreadplaneChat {
  protected readonly agent = injectAgent();
}
```

</hb-code-example>

</hb-expander>

The component-scoped provider gives this screen its own agent. The adapter registers cleanup with that injector's `DestroyRef`; leaving the screen disposes the agent. Move the provider to a longer-lived injector only when that longer conversation lifetime is intentional. Don't create a second agent for the same visible conversation.

## Mount the screen

Bootstrap the component in `src/main.ts`:

<hb-expander title="Complete src/main.ts">

<hb-code-example header="src/main.ts">

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { ThreadplaneChat } from './app/threadplane-chat';

bootstrapApplication(ThreadplaneChat).catch((error: unknown) => {
  console.error(error);
});
```

</hb-code-example>

</hb-expander>

Replace the root element in `src/index.html` with:

```html
<app-threadplane-chat></app-threadplane-chat>
```

Keep the Quickstart `/api/**` proxy pointing to `http://127.0.0.1:3001`. Start the Quickstart server in one terminal, then run the frontend from your Angular project in another:

```sh
ng serve --proxy-config proxy.conf.json
```

This standalone screen doesn't need `provideHashbrown`; retain that provider if other mounted components still use Hashbrown resources.

## Conversation history and cancellation

The first request asks for a two-step plan. The follow-up asks for a shorter second step while keeping the title and first step intact. The adapter includes the earlier conversation with the follow-up to the same endpoint.

With the Threadplane **0.3.3** adapter, cancellation aborts the active request. Text already received stays in the conversation. A failed request sets the adapter’s error state.

## Explore it in the workbench

<img src="/video/docs/canonical-workbench-threadplane-angular-result.png" alt="The Angular Threadplane chat shows the two-step trusted UI plan and its shorter second step alongside the requests and conversation state." width="1600" height="1000" loading="lazy" />

The installed Angular consumer uses the Hashbrown OpenAI adapter. The [example](/docs/angular/start/workbench) captures real provider output and the actual protocol events. The follow-up request to `/api/chat` includes the original user message, the completed assistant reply, and the new prompt.

The reply is text. The application revision stays at zero because explaining the plan leaves it unchanged.

The [capture and playback source](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-threadplane.ts) observes response bytes. The [checked server](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/threadplane-consumers/server/threadplane-app.ts) pins this lesson's plan instructions after request mapping.

## Keep policy on the server

The `system` value previously passed to `chatResource` doesn't move into `provideAgent`. If those instructions still matter, put trusted instructions and context in the server's request handling before enabling the new screen. See [server request customization](/docs/angular/concept/transform-request-options).

The AG-UI adapter changes how the browser talks to the endpoint. Authentication, authorization, thread ownership, request limits, and provider credentials remain application responsibilities. Use the [public endpoint pattern](/docs/angular/recipes/public-endpoint) before connecting real customer data. A message or state value supplied by the browser can't establish the caller's identity or permission.

The chat can display capabilities the backend emits. Replacing the UI doesn't translate a Hashbrown component registry, browser tool handler, structured-output schema, or saved thread store into Threadplane configuration.

## Next steps

Use [Migrate chat presentation to Threadplane](/docs/angular/migrations/threadplane) for an existing app. Review [Message history](/docs/angular/concept/message-history) before restoring conversations, and Threadplane's [AG-UI documentation](https://threadplane.ai/docs/ag-ui/getting-started/quickstart) for adapter-specific configuration.
