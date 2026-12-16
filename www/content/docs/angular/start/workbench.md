---
title: 'Conversation Workbench: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Follow real requests, streamed JSON, trusted components, and application state through one conversation.'
---

# Conversation workbench

I use one small example to follow a conversation from a prompt to a working interface. Ask for a two-step plan. Watch the JSON arrive, inspect the props, and accept the plan. Then ask for a shorter second step.

The Angular and React versions use the same example, styles, and capture model. Each version uses its own Hashbrown API and component renderer.

## Understand what an inspector can show

An application can observe several layers of one interaction: the user's message, request input, protocol events, parsed values, rendered components, and application state. Those layers answer different questions. A parsed value tells us what became available; an application receipt tells us what was saved.

<hb-diagram diagram="workbench-observations"> </hb-diagram>

Use the normal Hashbrown APIs to build the interface first. The [Quickstart](/docs/angular/start/quick) supplies a complete standalone implementation. An inspector and a recording store are optional application tooling, not prerequisites for using the SDK.

## Explore it in the workbench

Press **Replay** to follow `SummaryCard` from the model’s response to the rendered card.

<hb-workbench lesson="generative-ui">
</hb-workbench>

Select a step to pause there. **Inspect** replaces the steps with the data for that moment. **Source** follows the same step in the framework code. Choose **Steps** to return to the list. On a narrow screen, choose **All steps** to expand it.

## Run the example

Open [workbench.hashbrown.dev/angular.html](https://workbench.hashbrown.dev/angular.html) to start with a recording. For example, `/angular.html?lesson=tools` opens the Tools example at its first step. Choose **Live** to try a prompt or add `&mode=live` to the lesson URL. Return to the recording with **Example**. On narrow screens, use **↗** in the docs to open the full workbench for Live.

The hosted server rate-limits requests per visitor. For **Server threads** and **Public endpoints**, run Live on the local server below. Their demo sessions live in one process.

The [production recovery reference](/docs/angular/platform/b4run) uses a separate TypeScript/Postgres server. Run that host to restore native checkpoints and approvals; the public anonymous backend does not expose its endpoints.

To run it yourself, clone the [Hashbrown repository](https://github.com/liveloveapp/hashbrown), install its dependencies, and set `OPENAI_API_KEY` and `OPENAI_MODEL` in the server environment. Keep the key out of browser code.

```sh
npx nx workbench-serve www
```

Open `http://127.0.0.1:4370/angular.html`. The React version is available at `/react.html` on the same server.

The local server uses the real OpenAI adapter, keeps the model and output limit on the server, and cancels the provider request when the browser disconnects. It does not provide production identity, durable storage, or shared admission control.

## Choose one teaching focus

Open the sidebar with its toggle, Cmd+B or Ctrl+B to browse the twenty-eight lessons under Get started, Concepts, Production and Recipes. Each recording starts at the first step. Selecting a turn takes you to its first step, even if you have already watched it.

The lessons are:

| Lesson                                                                              | Local URL                                      | Follow                                                                     |
| ----------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| [First plan](/docs/angular/start/quick)                                             | `/angular.html?lesson=first-plan`              | One tool-free request and a trusted preview; no application write.         |
| [Messages and turns](/docs/angular/concept/ai-basics)                               | `/angular.html?lesson=conversation`            | Retained messages, stable thread identity and fresh run identity.          |
| [System instructions](/docs/angular/concept/system-instructions)                    | `/angular.html?lesson=system-instructions`     | Browser declaration and public effective policy at provider mapping.       |
| [Generative UI](/docs/angular/concept/components)                                   | `/angular.html?lesson=generative-ui`           | Streamed props and the trusted SummaryCard.                                |
| [Tools](/docs/angular/concept/functions)                                            | `/angular.html?lesson=tools`                   | Browser context, tool result, and continuation.                            |
| [Structured output](/docs/angular/concept/structured-output)                        | `/angular.html?lesson=structured-output`       | Plain typed plan data rendered by the application.                         |
| [Streaming](/docs/angular/concept/streaming)                                        | `/angular.html?lesson=streaming`               | Partial title text and resolved steps.                                     |
| [Schemas](/docs/angular/concept/schema)                                             | `/angular.html?lesson=schemas`                 | The exact response contract and application validation.                    |
| [Decisions](/docs/angular/concept/decisions)                                        | `/angular.html?lesson=decisions`               | Complete typed choices, confidence and explicit application.               |
| [Debugging](/docs/angular/concept/debugging)                                        | `/angular.html?lesson=debugging`               | Local HTTP denial, same-conversation recovery, and captured evidence.      |
| [Request transformation](/docs/angular/concept/transform-request-options)           | `/angular.html?lesson=request-transformation`  | Actual server callback, added instructions, and preserved provider fields. |
| [Prose](/docs/angular/recipes/prose)                                                | `/angular.html?lesson=prose`                   | Streamed Markdown and actual source-reference selection.                   |
| [Predictive suggestions](/docs/angular/recipes/predictive-actions)                  | `/angular.html?lesson=predictions`             | Current-context completions and explicit acceptance or dismissal.          |
| [UI selection](/docs/angular/recipes/ui-selection)                                  | `/angular.html?lesson=ui-selection`            | Whole candidate decisions, app-owned views, and manual choice.             |
| [Shared agent state](/docs/angular/concept/shared-agent-state)                      | `/angular.html?lesson=shared-state`            | Explicit local state replacement, agent drafts, commit, and rollback.      |
| [Activities](/docs/angular/concept/activities)                                      | `/angular.html?lesson=activities`              | Actual agent progress messages, links, and fresh activity IDs.             |
| [Interrupt and resume](/docs/angular/concept/interrupt-and-resume)                  | `/angular.html?lesson=interrupts`              | Complete approval batches and continuation within the same user turn.      |
| [Message history](/docs/angular/concept/message-history)                            | `/angular.html?lesson=message-history`         | Keep completed text, clear SDK history, restore and continue.              |
| [Save text conversations](/docs/angular/recipes/browser-history)                    | `/angular.html?lesson=save-text-conversations` | Explicit browser saves, hard refresh and validated text loading.           |
| [Server-owned threads](/docs/angular/recipes/threads)                               | `/angular.html?lesson=server-threads`          | Explicit server saves, refresh and version conflicts.                      |
| [Public endpoints](/docs/angular/recipes/public-endpoint)                           | `/angular.html?lesson=public-endpoint`         | Identity and ownership checks before provider work.                        |
| [Decisions in agents](/docs/angular/recipes/decisions-in-agents)                    | `/angular.html?lesson=agent-decisions`         | Server route decisions and fixed read-only handlers.                       |
| [JSON parser](/docs/angular/recipes/json-parser)                                    | `/angular.html?lesson=json-parser`             | Raw JSON, real parser values and final document validation.                |
| [Natural language forms](/docs/angular/recipes/natural-language-to-structured-data) | `/angular.html?lesson=natural-forms`           | Review, edit and explicitly apply a generated draft.                       |
| [UI Kits](/docs/angular/recipes/ui-kits)                                            | `/angular.html?lesson=ui-kits`                 | Actual kit registry, trusted variants, and explicit acceptance.            |
| [UI chatbot](/docs/angular/recipes/ui-chatbot)                                      | `/angular.html?lesson=ui-chatbot`              | A proposal, accepted state, and a read-only follow-up.                     |
| [JavaScript runtime](/docs/angular/concept/runtime)                                 | `/angular.html?lesson=javascript-runtime`      | Actual QuickJS code, validated host calls, results and errors.             |
| [Local models](/docs/angular/recipes/local-models)                                  | `/angular.html?lesson=local-models`            | Native model preparation, local structured chat and explicit acceptance.   |

Selecting a lesson opens a fresh page without sending a model request. Live conversations remain in memory within the current page.

Prose, predictive suggestions, and UI selection begin with the same application-owned plan at revision zero. Prose explains it without changing it. Predictive suggestions apply only after explicit acceptance. UI selection chooses a trusted view, and **Use view** or a manual choice commits that view. Predictions use completion snapshots; UI selection uses whole TypeSafe decisions. UI Kits and UI chatbot begin without an accepted plan; an explicit acceptance creates one.

The onboarding lessons keep the first steps small. **First plan** streams a trusted preview without tools or acceptance. **Messages and turns** uses plain text to follow history. **System instructions** compares browser configuration with policy observed at the provider boundary. Their **State** views remain unchanged.

The workflow lessons use real text chat wrapped by the checked local AG-UI agent. **Shared state** separates local form edits from SDK state and agent updates. **Activities** reports context validation and provider completion, rather than claiming the plan steps ran. **Interrupt and resume** asks two approval questions, continues the same user turn, and gives the next turn a fresh batch. Their State, Activities, and Interrupts inspectors follow actual SDK observations. The accepted application plan stays separate.

The JavaScript runtime lesson executes visible application-owned scripts against the plan without a model request. Code, host calls and outcomes are captured together; estimates never apply a plan.

## Follow a Generative UI turn

1. In **Live**, press **Send** with the first prompt. `uiChatResource` starts a real request.
2. The `readContext` browser tool returns the current plan and revision. Reading context does not change it.
3. Hashbrown sends the tool result in a continuation. The model selects the exposed `SummaryCard`.
4. Choose **Inspect** to see the incoming JSON and the props Hashbrown resolves. Angular renders those values in the trusted component.
5. Accept the plan after a successful response. This explicit action updates application state and advances its revision.

The next prompt stays in the conversation. Its tool call reads the accepted plan. A revised component is another proposal; rendering it does not apply it.

## Inspect and replay

Press **Replay** to play the current turn. Click a step or use the arrow buttons to move through the run. With focus outside a control, Space plays or pauses, the left and right arrows move by step, and Shift with an arrow changes turns. JavaScript runtime groups steps by run.

Playback reads captured data without calling the provider, running a tool or accepting a plan. While reviewing an earlier step in **Live**, choose **Latest** to return to the current conversation.

For individual events, open **Inspect**, then **Raw events and inspector**. Use **Requests** for HTTP and tool details, **State** for the selected snapshot and **More** for additional views. In Generative UI, compare **Streaming** and **Schema** in **UI**. Select **JSON** to switch between **Raw**, **Parsed** and **Resolved**. Choose **Back to steps** to close the inspector.

Use Tab to reach the active inspector tab. Left and right arrows switch views; Home and End go to the first and last view. Press Tab again to leave the tab strip and reach the panel controls or its readable content. The request-detail tabs use the same keys. Switching a view doesn't send a request or apply a plan.

In the raw inspector, turn on **Raw events** to put every captured frame on the scrubber. Focus it to step with the arrow keys or jump to the start or end with Home or End.

The Requests tab is a table of requests grouped by turn. It follows the player's playhead, so use the bottom scrubber to move through the run. Each row shows status, start, duration, events, and a waterfall, and tool calls sit under the request that called them. Select a request to open Overview, Messages, Tools, State, Raw request (as captured), and Response (every streamed event). Tool rows show Call, Result, and Raw. A failed HTTP request shows Overview and Raw. Press Escape or select **Close request detail** to go back to the table.

**New conversation** at the top of the lesson list starts an independent session; select a session under Conversations to return to it. Select **Keep open** to pin the list beside the chat. Sessions are kept in memory and clear on refresh.

## Read the code

- [Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/workbench.ts): `uiChatResource`, the browser tool, and the trusted component.
- [Shared capture model](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench.ts): immutable frames and revision-checked acceptance.
- [Capturing transport](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-transport.ts): request and event capture without changing the SDK stream.
- [Server](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/workbench-app.ts): bounded input and server-owned instructions, tools, and response schema.

Run `npx nx workbench-e2e www` to verify both SDK clients with deterministic HTTP events. The test report identifies this as `test-fixture`; it is not a live model run. The Decisions lesson additionally needs server-only `TYPESAFE_API_KEY` and `TYPESAFE_MODEL`. It uses a fixed application-owned plan and complete decision responses, while the generation lessons use OpenAI and streaming.

Set `WORKBENCH_LIVE=1` with your server credentials and model to verify the real provider path. Source provenance is shown in the workbench and written to the verification report.

Continue with [Exposing components](/docs/angular/concept/components), [Tool calling](/docs/angular/concept/functions), or [Streaming](/docs/angular/concept/streaming) to focus on one part of the conversation.

## Keep and Restore Completed Text

Open `/angular.html?lesson=message-history&mode=live` to keep, clear, and restore a completed exchange. The History inspector distinguishes the SDK transcript from the app's in-memory text copy. Open `/angular.html?lesson=save-text-conversations&mode=live` to save Lighthouse and Harbor explicitly, refresh, and load text into a new runtime.

Only successful completed text is saved. Browser slots do not restore shared state, activities, tools, or pending interrupts. The timeline after refresh starts a new capture; replay never requests or writes storage. See [Message history](/docs/angular/concept/message-history) and [Save text conversations](/docs/angular/recipes/browser-history).

## Add a chat screen with Threadplane

The [Threadplane walkthrough](/docs/angular/recipes/threadplane) uses the same two-step plan in a separately installed application. Its recording keeps Threadplane's actual chat controls inside the canonical inspector and timeline. Inspect the streamed text, request history, and unchanged application state together.

Threadplane is an installed integration pair alongside the 28 bundled lessons. It isn't another `?lesson=` route in the hosted workbench. Follow the checked installation instructions to run the consumer locally.
