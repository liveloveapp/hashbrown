---
title: 'UI Kits: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Package trusted components with reusable descriptions and prop schemas for generative UI conversations.'
---

# UI Kits

A UI kit packages components with the descriptions and prop schemas the model needs to use them. Share a kit when several conversations should use the same cards, status messages, and formatting rules. The application supplies executable components; the model selects from that catalogue and generates schema-constrained data.

Let’s package a delivery status card. We can pass the resulting kit into any UI conversation without repeating its component contract. Start with a read-only card so rendering a response has no application side effect.

<hb-concept-diagram concept="generative-ui"> </hb-concept-diagram>

## Package a delivery card

Start with the [Angular Quickstart](/docs/angular/start/quick). The following frontend example uses its configured Hashbrown provider and same-origin `/api/chat` endpoint. Keep the provider key and model configuration on the server. Create resources in an Angular injection context; the component below supplies one.

```ts
import { Component, input } from '@angular/core';
import { s } from '@hashbrownai/core';
import {
  createUiKit,
  exposeComponent,
  RenderMessageComponent,
  uiChatResource,
} from '@hashbrownai/angular';

@Component({
  selector: 'app-delivery-card',
  template: `<article aria-label="Delivery status">
    <h2>Delivery</h2>
    <p>{{ status() }}</p>
  </article>`,
})
export class DeliveryCard {
  readonly status = input.required<string>();
}
const deliveryKit = createUiKit({
  components: [
    exposeComponent(DeliveryCard, {
      name: 'DeliveryCard',
      description:
        'Display a read-only delivery status. Do not use for changing an order.',
      input: { status: s.string('A short delivery status') },
      children: false,
    }),
  ],
});

@Component({
  selector: 'app-delivery-assistant',
  imports: [RenderMessageComponent],
  template: `
    <button [disabled]="chat.isLoading()" (click)="show()">
      Show delivery
    </button>
    @if (chat.error()) {
      <p role="alert">The reply could not finish.</p>
    } @else {
      @for (message of chat.value(); track $index) {
        @if (message.role === 'assistant') {
          <hb-render-message [message]="message" />
        }
      }
    }
  `,
})
export class DeliveryAssistant {
  readonly chat = uiChatResource({
    system:
      'Demonstrate the delivery card with this public example: the parcel is due Friday.',
    components: [deliveryKit],
  });
  show() {
    this.chat.sendMessage({
      role: 'user',
      content: 'Show the delivery status.',
    });
  }
}
```

The delivery date is public example data supplied in the instructions. For a real order, retrieve its status through an authorized read-only tool and keep the authoritative result in application state. The model can misreport a tool result, so a generated status card is a presentation, not a database record.

Export the exposed component from a shared module as your catalogue grows. Compose kits through `components` rather than duplicating prop schemas. Use descriptions to distinguish similar components, and add a fallback when a component cannot render until required props resolve. Kit reuse does not authorize callbacks or make partial output safe to apply.

## Explore it in the workbench

One kit exposes two views of a [two-step plan](/docs/angular/start/workbench). The model selects `SummaryCard` for an overview and `StepsCard` for an ordered revision. Both requests use the same component registry and schemas.

<hb-workbench lesson="ui-kits">
</hb-workbench>

The browser’s `readContext` tool returns the accepted plan and revision. Changing the presentation leaves that revision untouched until the user accepts the new proposal.

## Build once, pass the kit

The checked client exposes `SummaryCard` and `StepsCard`, then calls `createUiKit()`. Each definition describes when to use that component, its prop schemas, and its streaming fallback.

Pass the resulting kit to `uiChatResource()` through `components`:

```ts
import { createUiKit, uiChatResource } from '@hashbrownai/angular';

const kit = createUiKit({ components: exposedComponents });
const chat = uiChatResource({
  system: instructions,
  components: [kit],
  tools: [readContext],
  transport,
});
```

This is the composition point from the example. The [complete Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/ui-kit-workbench.ts) includes the exposed components, fixed instructions, tool, transport, and lifecycle setup. The `exposedComponents`, `instructions`, `readContext`, and `transport` values in this small excerpt come from that setup. Create the chat resource in an Angular injection context, as the checked session service does.

A kit packages the trusted component contract. It does not make a component's event handler safe automatically. Our Accept handler still validates the completed original response, current request, application revision, and reviewed plan.

A streaming fallback can appear before required props resolve. The component can also keep receiving updated props after it first renders. Neither stage guarantees successful completion.

## Require the context step

An instruction alone does not guarantee that a model will call a tool. In this example, the server requires `readContext` before allowing a UI response. Once a successful context result belongs to the current turn, it disables further tool calls for that response.

This is the example's server policy, implemented through the OpenAI adapter. It is not automatic behavior supplied by a kit or a chat hook.

## Implementation

- [Server-enforced context sequence](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/workbench-ui-policy.ts).
- [Angular kit and UI chat client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/ui-kit-workbench.ts).
- [Shared component contract and pinned lesson policy](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-ui-kits.ts).
- [Capture and acceptance guards](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench.ts).

Start with [Exposing components](/docs/angular/concept/components) for a single trusted component. Continue with [the UI chatbot](/docs/angular/recipes/ui-chatbot) to connect a proposal, acceptance, and a read-only follow-up. [UI selection](/docs/angular/recipes/ui-selection) covers a separate decision boundary.

See the [`createUiKit` API reference](/api/angular/createUiKit) for the full kit contract, composition, and selectability options.
