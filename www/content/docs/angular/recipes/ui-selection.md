---
title: 'UI Selection: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Choose among application-owned views with typed candidates, confidence filtering, and manual control.'
---

# UI Selection

Sometimes the data and components are already known, and only the choice of view needs language understanding. UI selection lets a model choose a candidate ID while the application supplies the element and all its data. Use it for a compact summary versus a detailed list, or another small set of equivalent views.

Let’s choose how to display a delivery. A low-confidence choice should leave manual controls available. Selecting a view does not grant access to its data.

<hb-diagram diagram="recipe-ui-selection-branches"> </hb-diagram>

## Choose among application views

Start with the [Angular Quickstart](/docs/angular/start/quick) and a configured [TypeSafe decision endpoint](/docs/angular/platform/typesafe). Decisions use the provider’s `decision.url` (normally `/api/decide`), separately from AG-UI chat. Pin the matching candidate schema on the server and keep TypeSafe credentials there. The resource below is created in its component injection context.

```ts
import { Component, signal } from '@angular/core';
import { UiDecisionComponent, uiDecisionResource } from '@hashbrownai/angular';

@Component({
  selector: 'app-delivery-summary',
  template: `<p>Due Friday · 2 items</p>`,
})
export class DeliverySummary {}
@Component({
  selector: 'app-delivery-items',
  template: `<ul>
    <li>Notebook</li>
    <li>Pen</li>
  </ul>`,
})
export class DeliveryItems {}

@Component({
  selector: 'app-delivery-view',
  imports: [UiDecisionComponent],
  template: `
    <button (click)="input.set('Show the individual items')">
      Choose a view
    </button>
    <hb-ui-decision [resource]="choice" />
    @if (choice.error()) {
      <p role="alert">Choose a view manually or try again.</p>
    }
  `,
})
export class DeliveryView {
  readonly input = signal<string | null>(null);
  readonly choice = uiDecisionResource({
    input: this.input,
    system: 'Choose a delivery view matching the request.',
    select: 'one',
    minConfidence: 0.75,
    candidates: [
      {
        id: 'summary',
        description: 'A brief delivery overview',
        component: DeliverySummary,
      },
      {
        id: 'items',
        description: 'A detailed item list',
        component: DeliveryItems,
      },
    ],
  });
}
```

This example previews a choice and never changes delivery data. The candidate IDs, descriptions, order, and application-owned data must agree with the server contract. Confidence below `0.75` can leave the preview empty; display manual summary and item controls alongside it in a full screen. Confidence is a model score, not calibrated accuracy. If you persist the selected view, require a separate action and recheck the current request and application revision.

## Explore it in the workbench

The application owns the [two-step plan](/docs/angular/start/workbench) and both views of it. `uiDecisionResource` with `select: 'one'` asks the model to choose a candidate ID. The endpoint `/api/workbench/ui-selection` returns the whole decision and its confidence score.

<hb-workbench lesson="ui-selection">
</hb-workbench>

The first choice saves the summary view at revision `1`. A subsequent manual choice saves the ordered view at revision `2`. Neither action rewrites the plan’s title or steps.

## Register known candidates

Both clients and the server share these IDs, descriptions, and order:

<hb-code-example header="runtime/workbench-recipes.ts">

```ts
export const workbenchSelectionOptions = [
  {
    id: 'summary',
    description:
      'Show the plan title and a brief overview of the two-step plan.',
  },
  {
    id: 'steps',
    description: 'Show the plan as an ordered list of its two steps.',
  },
] as const;
```

</hb-code-example>

The framework binds each candidate to a component with the fixed plan as its props. The server pins the matching selection schema. Browser-supplied questions cannot replace those candidates or turn selection into generated props.

<hb-code-example header="runtime/workbench-recipes.ts">

```ts
export const workbenchSelectionSchema = createSelectionSchema(
  workbenchSelectionOptions,
  'one',
);
```

</hb-code-example>

This is different from [Generative UI](/docs/angular/concept/components), where the model supplies schema-constrained props for exposed components. Here it chooses between elements the application already constructed.

## Use the framework API

The checked client connects the lesson to the real SDK:

<hb-code-example header="angular/src/app/selection-workbench.ts" moment="selection-result-1">

```ts
protected readonly resource = uiDecisionResource({
    input: computed(() => this.request()),
    system: workbenchSelectionSystem,
    candidates,
    select: 'one',
    minConfidence: workbenchSelectionMinConfidence,
    optionOrder: 'declared',
    debounce: 0,
    transport: (request, signal) =>
      createWorkbenchDecisionTransport(
        this.store(),
        this.request().requestId,
        undefined,
        getWorkbenchLesson(window.location.search).endpoint,
      )(request, signal),
  });
```

</hb-code-example>

## Keep confidence and manual control explicit

The application requires confidence of at least `0.75`. This score is model metadata. It is not a calibrated probability of correctness. Below the threshold, the response still contains a choice but the SDK returns no selected candidate.

A manual choice cancels pending selection work. A late response cannot replace the user’s choice.

## Keep the server boundary

The canonical server is a local development host. Add authentication, authorization, and request controls before exposing a credential-backed endpoint. Candidate validation does not prove that a user can access the data shown by a component.

Both the normal server and live verifier choose the server-owned TypeSafe schema for this lesson. The decision protocol stays separate from AG-UI chat routes. Keep credentials on the server and connect disconnects to cancellation.

Read the [framework client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/selection-workbench.ts) and [shared candidate contract](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-recipes.ts). See [TypeSafe](/docs/angular/platform/typesafe) for setup and [Decisions](/docs/angular/concept/decisions) for complete typed choices.
