---
title: 'Introduction: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Build a two-step plan with a trusted component, streaming values, and application-owned behavior.'
---

# Introduction

Hashbrown is an open source framework for building generative user interfaces in Angular. It connects a model response to the components and behavior your application already owns.

A model can help a user search, summarize, plan, or complete a form. The interface still needs a clear contract: what the model may return, how to display a response while it arrives, and which actions the application permits. Hashbrown gives us APIs for those boundaries.

## Start with the result your interface needs

Use text for an answer the user will read. Use a schema when your application needs typed values. Use generative UI when the model should select from your own components and supply their props. Tools let the model request application data or actions through functions you explicitly expose.

For example, a support application might return a status summary, render an order card, and offer a separate **Contact support** action. The model supplies the response; your component supplies the markup and the action handler.

<hb-concept-diagram concept="generative-ui">
</hb-concept-diagram>

<a id="start-with-one-component"></a>

## Build an ordinary application first

The [Quickstart](/docs/angular/start/quick) walks through a complete small app: a server endpoint, one component, its prop schema, and a chat where you can edit the prompt, ask follow-up questions, and retry a failed request. The component is ordinary Angular code, and the provider credentials remain on the server.

Keep rendering separate from applying a change. A generated card is a proposal. Saving data, changing an order, or running a workflow requires the checks and user interaction appropriate to your application.

## Explore it in the workbench

In this [two-step plan](/docs/angular/start/workbench), the model supplies the title and steps. Hashbrown validates the props, and Angular renders `SummaryCard`. This first example leaves application state unchanged.

<hb-workbench lesson="first-plan">
</hb-workbench>

## Extending the plan

We'll keep the plan as we introduce each capability:

- [Messages and turns](/docs/angular/concept/ai-basics) follows a second request in the same conversation.
- [System instructions](/docs/angular/concept/system-instructions) separates the current user request from the policy our server owns.
- [Exposing components](/docs/angular/concept/components) adds an explicit acceptance action.
- [Tool calling](/docs/angular/concept/functions) lets the model read the plan's current application state.
- [Structured output](/docs/angular/concept/structured-output) returns typed plan data for our own renderer.

Continue with the [Quickstart](/docs/angular/start/quick), or read [How Hashbrown works](/docs/angular/start/how-it-works) to follow the request from the browser to the provider and back.
