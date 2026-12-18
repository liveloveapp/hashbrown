---
title: 'Conversation Workbench: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Follow real requests, streamed JSON, trusted components, and application state through one conversation.'
---

# Conversation workbench

The [conversation workbench](https://workbench.hashbrown.dev/angular.html) pairs model responses with the Angular code that renders them. Both framework clients use the same plan and capture format.

## From request to application state

The request identifies the tools and response schema available to the model. AG-UI events describe the run. Parsed values determine what can render, while the application revision identifies what the user has accepted.

<hb-diagram diagram="workbench-observations"> </hb-diagram>

The [Quickstart](/docs/angular/start/quick) implements the client and endpoint without a recording store.

## Explore it in the workbench

The browser tool `readContext` returns the current plan and revision. Hashbrown sends that result in a continuation. The model selects `SummaryCard` and supplies the props that Angular renders. Acceptance advances the revision. The next request reads the saved plan.

<hb-workbench lesson="generative-ui">
</hb-workbench>

## Run the example

The hosted service rate-limits requests per visitor. Server threads and public endpoints require a local server because the example keeps session and thread records in one process.

The [production recovery reference](/docs/angular/platform/b4run) uses a separate TypeScript/Postgres server. Run that host to restore native checkpoints and approvals; the public anonymous backend does not expose its endpoints.

To run it yourself, clone the [Hashbrown repository](https://github.com/liveloveapp/hashbrown), install its dependencies, and set `OPENAI_API_KEY` and `OPENAI_MODEL` in the server environment. Keep the key out of browser code.

```sh
npx nx workbench-serve www
```

The local clients are [React](http://127.0.0.1:4370/react.html) and [Angular](http://127.0.0.1:4370/angular.html).

The local server uses the real OpenAI adapter, keeps the model and output limit on the server, and cancels the provider request when the browser disconnects. It does not provide production identity, durable storage, or shared admission control.

## Lesson reference

| Lesson                                                                              | Local URL                                      | Behavior                                                                      |
| ----------------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------- |
| [First plan](/docs/angular/start/quick)                                             | `/angular.html?lesson=first-plan`              | One tool-free request and a trusted preview; no application write.            |
| [Messages and turns](/docs/angular/concept/ai-basics)                               | `/angular.html?lesson=conversation`            | Retained messages, stable thread identity and fresh run identity.             |
| [System instructions](/docs/angular/concept/system-instructions)                    | `/angular.html?lesson=system-instructions`     | Browser declaration and public effective policy at provider mapping.          |
| [Generative UI](/docs/angular/concept/components)                                   | `/angular.html?lesson=generative-ui`           | Streamed props and the trusted SummaryCard.                                   |
| [Tools](/docs/angular/concept/functions)                                            | `/angular.html?lesson=tools`                   | Browser context, tool result, and continuation.                               |
| [Tool grouping](/docs/angular/concept/functions#display-tool-steps)                 | `/angular.html?lesson=tool-grouping`           | Consecutive successes share a row. A failed order lookup stays separate.      |
| [Sources and attributions](/docs/angular/concept/sources-attribution)               | `/angular.html?lesson=sources-attribution`     | Two unique sources and three answer-level attributions.                       |
| [Structured output](/docs/angular/concept/structured-output)                        | `/angular.html?lesson=structured-output`       | Plain typed plan data rendered by the application.                            |
| [Streaming](/docs/angular/concept/streaming)                                        | `/angular.html?lesson=streaming`               | Partial title text and resolved steps.                                        |
| [Schemas](/docs/angular/concept/schema)                                             | `/angular.html?lesson=schemas`                 | The exact response contract and application validation.                       |
| [Custom schema](/docs/angular/concept/schema#customize-a-field)                     | `/angular.html?lesson=custom-schema`           | Convert pickup times to dates and check that the end follows the start.       |
| [Schema interop](/docs/angular/recipes/using-zod)                                   | `/angular.html?lesson=schema-interop`          | Compare pickup windows and timestamps in Skillet, Zod and ArkType.            |
| [Decisions](/docs/angular/concept/decisions)                                        | `/angular.html?lesson=decisions`               | Complete typed choices, confidence and explicit application.                  |
| [Debugging](/docs/angular/concept/debugging)                                        | `/angular.html?lesson=debugging`               | Local HTTP denial, same-conversation recovery, and captured evidence.         |
| [HTTP retries](/docs/angular/migrations/v0-9#retry-a-rejected-request)              | `/angular.html?lesson=http-retries`            | One rejected request and an automatic retry before streaming.                 |
| [Conversation recovery](/docs/angular/concept/conversation-recovery)                | `/angular.html?lesson=conversation-recovery`   | A carrier record settles a pending label request without repeating the write. |
| [Request transformation](/docs/angular/concept/transform-request-options)           | `/angular.html?lesson=request-transformation`  | Actual server callback, added instructions, and preserved provider fields.    |
| [Prose](/docs/angular/recipes/prose)                                                | `/angular.html?lesson=prose`                   | Streamed Markdown and actual source-reference selection.                      |
| [Expose Markdown](/docs/angular/migrations/prose)                                   | `/angular.html?lesson=expose-markdown`         | The model supplies Markdown and the app configures citations.                 |
| [Predictive suggestions](/docs/angular/recipes/predictive-actions)                  | `/angular.html?lesson=predictions`             | Current-context completions and explicit acceptance or dismissal.             |
| [UI selection](/docs/angular/recipes/ui-selection)                                  | `/angular.html?lesson=ui-selection`            | Whole candidate decisions, app-owned views, and manual choice.                |
| [Shared agent state](/docs/angular/concept/shared-agent-state)                      | `/angular.html?lesson=shared-state`            | Explicit local state replacement, agent drafts, commit, and rollback.         |
| [Activities](/docs/angular/concept/activities)                                      | `/angular.html?lesson=activities`              | Actual agent progress messages, links, and fresh activity IDs.                |
| [Subagents](/docs/angular/concept/activities#follow-native-subagent-invocations)    | `/angular.html?lesson=subagents`               | Overlapping runs and replies linked by `subagentRunId`.                       |
| [Interrupt and resume](/docs/angular/concept/interrupt-and-resume)                  | `/angular.html?lesson=interrupts`              | Complete approval batches and continuation within the same user turn.         |
| [Message history](/docs/angular/concept/message-history)                            | `/angular.html?lesson=message-history`         | Keep completed text, clear SDK history, restore and continue.                 |
| [Save text conversations](/docs/angular/recipes/browser-history)                    | `/angular.html?lesson=save-text-conversations` | Explicit browser saves, hard refresh and validated text loading.              |
| [Server-owned threads](/docs/angular/recipes/threads)                               | `/angular.html?lesson=server-threads`          | Explicit server saves, refresh and version conflicts.                         |
| [Public endpoints](/docs/angular/recipes/public-endpoint)                           | `/angular.html?lesson=public-endpoint`         | Identity and ownership checks before provider work.                           |
| [Production recovery](/docs/angular/platform/b4run)                                 | `/angular.html?lesson=production-recovery`     | Pending approvals restored from Postgres after a restart.                     |
| [Decisions in agents](/docs/angular/recipes/decisions-in-agents)                    | `/angular.html?lesson=agent-decisions`         | Server route decisions and fixed read-only handlers.                          |
| [JSON parser](/docs/angular/recipes/json-parser)                                    | `/angular.html?lesson=json-parser`             | Raw JSON, real parser values and final document validation.                   |
| [Natural language forms](/docs/angular/recipes/natural-language-to-structured-data) | `/angular.html?lesson=natural-forms`           | Review, edit and explicitly apply a generated draft.                          |
| [UI Kits](/docs/angular/recipes/ui-kits)                                            | `/angular.html?lesson=ui-kits`                 | Actual kit registry, trusted variants, and explicit acceptance.               |
| [UI chatbot](/docs/angular/recipes/ui-chatbot)                                      | `/angular.html?lesson=ui-chatbot`              | A proposal, accepted state, and a read-only follow-up.                        |
| [JavaScript runtime](/docs/angular/concept/runtime)                                 | `/angular.html?lesson=javascript-runtime`      | Actual QuickJS code, validated host calls, results and errors.                |
| [Provider code execution](/docs/angular/platform/openai#code-execution)             | `/angular.html?lesson=provider-code-execution` | Scripted provider events carry a calculation and a CSV citation.              |
| [Local models](/docs/angular/recipes/local-models)                                  | `/angular.html?lesson=local-models`            | Native model preparation, local structured chat and explicit acceptance.      |

## Inspect and replay

Recordings contain immutable snapshots of each turn. Playback makes no provider requests, executes no tools, and cannot commit application changes. The tool grouping, subagent and HTTP retry examples run the SDK against scripted responses in the browser. QuickJS executes application scripts locally.

A refresh clears in-memory conversations. A saved text exchange can restore user and assistant messages. Resuming pending work requires a server checkpoint.

## Read the code

- [Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/workbench.ts): `uiChatResource`, the browser tool, and the trusted component.
- [Shared capture model](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench.ts): immutable frames and revision-checked acceptance.
- [Capturing transport](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-transport.ts): request and event capture without changing the SDK stream.
- [Server](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/workbench-app.ts): bounded input and server-owned instructions, tools, and response schema.

Run `npx nx workbench-e2e www` to verify both SDK clients with deterministic HTTP events. The test report identifies this as `test-fixture`; it is not a live model run. The Decisions lesson additionally needs server-only `TYPESAFE_API_KEY` and `TYPESAFE_MODEL`. It uses a fixed application-owned plan and complete decision responses, while the generation lessons use OpenAI and streaming.

Set `WORKBENCH_LIVE=1` with your server credentials and model to verify the real provider path. Source provenance is shown in the workbench and written to the verification report.

Continue with [Exposing components](/docs/angular/concept/components), [Tool calling](/docs/angular/concept/functions), or [Streaming](/docs/angular/concept/streaming) to focus on one part of the conversation.

## Threadplane integration

The [Threadplane example](/docs/angular/recipes/threadplane) uses a separately installed chat client. It shares the two-step plan scenario and has its own runtime and deployment requirements.
