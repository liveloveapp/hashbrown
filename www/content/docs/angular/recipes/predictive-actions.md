---
title: 'Predictive suggestions: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Request known next actions from an application snapshot and require current context and explicit acceptance.'
---

# Predictive suggestions

Predictive suggestions offer a short list of useful next actions from the current application state. Use them to reduce navigation in an editor, planner, or dashboard. The application defines the action catalogue and executes the accepted action; the model proposes an ID and a reason.

Let’s suggest the next step for an article draft. Each explicit request captures a revision and a fresh context ID. If the draft changes while the response arrives, those suggestions become stale.

<hb-diagram diagram="recipe-prediction-freshness"> </hb-diagram>

## Request a suggestion from a snapshot

Start with the [Angular Quickstart](/docs/angular/start/quick). The following frontend example uses its configured Hashbrown provider and same-origin `/api/chat` endpoint. Keep the provider key and model configuration on the server. Create resources in an Angular injection context; the component below supplies one.

```ts
import { Component, signal } from '@angular/core';
import { s } from '@hashbrownai/core';
import { structuredCompletionResource } from '@hashbrownai/angular';

export const suggestionSchema = s.object('Next action for this draft', {
  contextId: s.string('Copy the input context ID exactly'),
  actionId: s.enumeration('A known action', ['preview', 'proofread', 'none']),
  reason: s.string('A short reason for the suggestion'),
});

@Component({
  selector: 'app-article-suggestions',
  template: `
    <button [disabled]="result.isLoading()" (click)="generate()">
      Suggest next action
    </button>
    @if (result.error()) {
      <p role="alert">Generation failed. Try again.</p>
    } @else {
      <pre>{{ preview() }}</pre>
    }
  `,
})
export class ArticleSuggestions {
  readonly input = signal<{
    contextId: string;
    revision: number;
    draft: string;
  } | null>(null);
  readonly result = structuredCompletionResource({
    input: this.input,
    schema: suggestionSchema,
    system: 'Suggest one next action. Do not execute it.',
  });
  preview() {
    return JSON.stringify(this.result.preview(), null, 2);
  }
  generate() {
    this.input.set({
      contextId: crypto.randomUUID(),
      revision: 3,
      draft: 'A guide to Lisbon',
    });
  }
}
```

The revision `3` and article text are fixed example data. In an editor, copy both from the current document in the request handler. `null` keeps completion idle; each button press supplies a fresh context ID. This component only previews the proposal.

Before offering **Accept**, require a successful completed request, a known action ID, a bounded nonempty reason, and an exact match to the captured context ID and current document revision. Recheck them in the acceptance handler. Map `preview` and `proofread` to application functions; treat `none` as a valid empty recommendation. Dismissal changes presentation only. A new request, a changed document, cancellation, or an error makes the earlier proposal unavailable.

## Explore it in the workbench

`structuredCompletionResource` sends a snapshot of the [two-step plan](/docs/angular/start/workbench), a prompt, and a fresh `contextId` to `/api/workbench/predictions`. Each completion depends on that snapshot. The application supplies any history it needs.

<hb-workbench lesson="predictions">
</hb-workbench>

Dismissing a suggestion hides it for that response. The plan stays at revision `0`, so a new request can suggest the same action. Accepting a fresh suggestion advances the revision to `1`. Earlier proposals are now stale, and the next snapshot excludes the accepted action from consideration.

## Keep the catalogue in the application

The model supplies an ID and a reason. It does not supply executable code, invent an action name, or call a write tool. Here, acceptance saves `nextAction` and `acceptedActions` in local state. It does not record the screen or perform an external operation.

<hb-code-example header="runtime/workbench-recipes.ts">

```ts
export const workbenchActionLabels: Readonly<
  Record<WorkbenchActionId, string>
> = {
  record: 'Record the demo',
  review: 'Review the demo',
  clarify: 'Clarify progress',
};
```

</hb-code-example>

The shared schema constrains the response shape:

<hb-code-example header="runtime/workbench-recipes.ts" moment="suggestions-ready-1">

```ts
export const workbenchPredictionsSchema = s.object(
  'Current-context predictive suggestions',
  {
    contextId: s.string('Copy the current input contextId exactly'),
    suggestions: s.array(
      'Zero to three unique suggestions excluding accepted actions',
      s.object('A catalogue action proposal', {
        actionId: s.enumeration('Application action', workbenchActionLabels),
        reason: s.string('Nonempty concise reason, at most 140 characters'),
      }),
    ),
  },
);
```

</hb-code-example>

The application also checks the current `contextId`, successful completion, captured revision, unique known IDs, and nonempty reasons of at most 140 characters. It rejects more than three proposals. Already accepted or dismissed actions are not actionable.

A valid empty array means there are no new suggestions. Show that result without treating it as a request failure. These suggestions do not include a confidence score; their schema and context checks do not prove that the proposed action is useful.

## Use the framework API

The checked client connects the lesson to the real SDK:

<hb-code-example header="angular/src/app/predictions-workbench.ts" moment="suggestions-ready-1">

```ts
private readonly resource = structuredCompletionResource({
    input: computed(() => this.request()),
    system: workbenchPredictionsSystem,
    schema: workbenchPredictionsSchema,
    debounce: 0,
    retries: 0,
    transport: {
      name: 'RecipePredictionsTransport',
      send: (request) =>
        createWorkbenchTransport(
          this.store(),
          undefined,
          getWorkbenchLesson(window.location.search).endpoint,
        ).send(request),
    },
  });
```

</hb-code-example>

## Capture context before sending

Keep the initial completion input `null` until the user requests suggestions. Give each explicit request a fresh context ID, including repeated prompts. Copy the current application snapshot rather than reading changing state halfway through the response.

Each completion receives the current application snapshot. Previous suggestions remain visible in the transcript but are excluded from the model input.

Changing application state does not silently apply or regenerate suggestions. A new request is explicit. When accepting an item, recheck the current context and revision inside the handler, even if the button was enabled when it rendered.

## Handle replacement and failure

The application accepts suggestions only from a complete, valid response for the current snapshot. Cancellation or a replacement request immediately invalidates the previous result.

Read the [framework client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/predictions-workbench.ts) and [shared recipe contracts](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-recipes.ts). Continue with [Structured output](/docs/angular/concept/structured-output) for schema-driven responses and [UI selection](/docs/angular/recipes/ui-selection) for choosing an application-owned view.
