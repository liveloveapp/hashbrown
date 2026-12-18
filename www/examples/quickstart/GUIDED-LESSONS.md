# Guided workbench rollout

All 38 lessons share the result and steps player in React and Angular. The original `tools` and `prose` lessons cover tool calls and Markdown citations. The first Prose turn resolves a citation. The cancelled follow-up retains the partial Markdown and its stopped status. The table covers the six rollout waves. Nine scripted scenarios follow. The production recovery recording uses the same player and its Live session requires a separate host.

| Wave | Lesson ID                 | Evidence to show and verify                                                                                                           |
| ---- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `first-plan`              | One request streams card props into a preview. There is no tool call or application write.                                            |
| 1    | `conversation`            | The second request includes the first text exchange. Show the retained messages and the new reply.                                    |
| 1    | `generative-ui`           | Follow the model’s `SummaryCard` selection through partial props to the framework component. Only `accept` changes the plan.          |
| 1    | `structured-output`       | Show parsed `title` and `steps` as data. The application supplies the view.                                                           |
| 1    | `streaming`               | Seek through the growing title and resolved steps. Keep the partial preview distinct from the completed plan.                         |
| 1    | `schemas`                 | Compare `input.forwardedProps.hashbrown.responseSchema` in the request with the parsed document.                                      |
| 2    | `system-instructions`     | Compare the browser’s system message with the captured adapter policy in `instructions`.                                              |
| 2    | `request-transformation`  | Show the sanitized `transformation.before`, `after` and `preserved` fields for the selected request.                                  |
| 2    | `debugging`               | Keep the first HTTP 403 and error visible when revisiting the failed turn. Show the successful retry separately.                      |
| 2    | `decisions`               | Show the whole `decision` with confidence. A later `choose` records the application action.                                           |
| 2    | `predictions`             | Tie suggestions to `recipe.contextId`. Dismissal hides a suggestion. A later choice acts on a fresh set.                              |
| 2    | `ui-selection`            | Show the candidate and confidence. Distinguish using the suggestion from a manual choice via `manual`.                                |
| 2    | `ui-kits`                 | Match the captured registry and schema to `SummaryCard` then `StepsCard`. Each acceptance advances the revision.                      |
| 2    | `ui-chatbot`              | The accepted card feeds a read-only `PlanReading` in the follow-up. Keep its revision unchanged.                                      |
| 3    | `message-history`         | Show `keep`, `clear` and `restore` against SDK messages, then inspect the follow-up request.                                          |
| 3    | `save-text-conversations` | After reload, separate slot selection, load, reply and explicit save. Selection alone leaves the chat untouched.                      |
| 3    | `agent-decisions`         | Pair the route and confidence in `history.agent` with the selected handler. Attribute the clarify and record replies to the handlers. |
| 3    | `json-parser`             | Inspect `history.authoring` for raw JSON, parser progress, source completion and validated document independently.                    |
| 3    | `natural-forms`           | Follow review, field edit and apply through `history-app`. Only apply commits the reviewed draft.                                     |
| 4    | `shared-state`            | Separate local state replacement from the agent’s draft and ready transitions in `workflow.state`.                                    |
| 4    | `activities`              | Link each activity to its run. The stages report context checks and reply completion. Plan steps remain unexecuted.                   |
| 4    | `interrupts`              | Show the pending batch, form and same-turn resume. Turn two ends paused on a fresh batch.                                             |
| 5    | `javascript-runtime`      | Show code, host calls and outcomes. Runs three and four fail before run five recovers. No model participates.                         |
| 5    | `local-models`            | Show explicit preparation, the native Chrome request and two accepted revisions. Omit HTTP status for native inference.               |
| 6    | `public-endpoint`         | Follow the server operations from anonymous 401 through authorized chat to foreign-owner 404.                                         |
| 6    | `server-threads`          | After reload, show the competing save, stale 409 and explicit reload. Preserve unsaved chat until reload.                             |
| 6    | `production-recovery`     | The entire post-reload capture is turn zero. Show the paused recovery, explicit resume and revision-one application receipt.          |

## Scripted lessons

These nine lessons run locally with fixed inputs and no model credentials. Check real SDK output in both frameworks. Scripted events and document fragments should remain clearly identified.

- `tool-grouping` groups two successful server calls and keeps the third order’s timeout separate. Expanding the group reveals both original orders.
- `sources-attribution` shows two answers that share a policy. `collectTurnSources` retains two unique sources. `collectTurnAttributions` preserves three records, each with its original answer ID.
- `subagents` starts two calls named Returns. The receipt check starts second and finishes first. Follow `subagentRunId` to verify each reply stays with the right call.
- `http-retries` returns HTTP 429 with `Retry-After: 1`. The one-second wait overrides the configured 500 ms delay. HTTP 200 starts the only response stream. In Live, a six-second wait exceeds the five-second budget and skips the retry.
- `custom-schema` previews delivery instructions, compares a timestamp with its UTC representation and shows the end field issue for a zero-length pickup window.
- `schema-interop` compares three pickup windows in Skillet, Zod and ArkType. The last two rows isolate a missing offset and sub-millisecond precision.
- `conversation-recovery` restores a pending label request and checks the carrier’s receipt. The known result reuses label RL-1041. A missing receipt leaves the outcome unknown. Neither path issues another label.
- `expose-markdown` streams only the Markdown children prop. The application owns the renderer, caret and citation handling.
- `provider-code-execution` projects scripted Code Interpreter events through the SDK. Read the code argument, the $42 log output and the CSV citation separately. The browser neither executes Python nor fetches a file.

## Add a lesson

1. Start with failing tests alongside `www/test/workbench-core-steps.spec.ts`, `workbench-advanced-steps.spec.ts` and `workbench-results.spec.ts`. Read both SDK captures from `www/public/video/docs/canonical-workbench-<media>-<sdk>-capture.json`. Check the lesson and framework inside each file. Include incomplete, failed and cancelled runs.
2. Map each step to its original frame index in `runtime/workbench-result-steps.ts`. Use event kinds and payloads instead of offsets or fixed step counts. Fourteen lessons include turn zero. Preserve setup before the first prompt and allow runs with no prompt. Keep later choices, saves and approvals distinct from completion.
3. Derive the read-only result from the selected frame in `runtime/workbench-recorded.ts`. Keep the React and Angular renderers free of calls to Live clients. Retain the lesson’s SDK controls and raw inspector in Live. Attribute steps to the actual actor, including the server or local runtime where needed. Map each focus in `runtime/workbench-source-focus.ts` and `www/src/lib/workbench-source-excerpts.ts` to a checked SDK excerpt.
4. Register the lesson in `runtime/workbench-lessons.ts`. The guided list is derived from that registry. In `www/src/tools/build-workbench.ts` and capture tests, resolve media names with `workbenchMediaName` from `www/src/components/workbench/workbench-media.ts`. Only the media names shorten `generative-ui` to `ui` and `structured-output` to `structured`. Keep canonical IDs in URLs and standalone `/captures/<lesson>-<sdk>.json` output. Include the input captures in `www/project.json` for Nx cache invalidation.
5. Add concise examples for the same focus keys in `www/src/lib/workbench-code/`. Show one concept per example and anchor highlights to the operation the step demonstrates. Use the public SDK and the correct renderer syntax. Keep instrumentation and lesson branching in the full implementation. The source tests check each example and the underlying full-file ranges independently.

## Verify a change

- Exercise `/<sdk>.html?lesson=<id>` with and without `&mode=live`, docs panels and launchers, and existing blog embeds. Keep surrounding copy focused on the behavior the lesson demonstrates. Docs and standalone replay start manually. Only opted-in blog recordings may start when the bottom enters view. Respect reduced motion and manual control. Preserve video fallback and after-reload notices.
- Test desktop, narrow screens and keyboard control. Revisit each turn at step one. Steps, Inspect and Source must retain the same frame, highlight the matching lines and keep the player still. Replay must never send a prompt, run code, prepare a model, submit approvals or write application state.
- Run `www/src/tools/verify-guided-workbench.ts` via the browser check below. It walks every recorded step on the public URL, checks source highlighting, and switches between Live and Example. Keep `&mode=debug` for checks that require the raw shell.
- Keep `public-endpoint` and `server-threads` Live on loopback. Preserve the separate `production-reference` host and setup link for `production-recovery`. The full guided check includes both recovery recordings. The hosted fixture suite excludes that backend. `www/test/production-reference-captures.spec.ts` checks the recovery evidence.

Run from the repository root, sequentially. Replace the example subset with the hosted lesson IDs under test. The full fixture check uses both SDKs.

```sh
npx nx test www
npx nx lint www
npx nx build www
WORKBENCH_LIVE=0 WORKBENCH_RECORD=0 WORKBENCH_LESSONS=first-plan,conversation npx nx workbench-e2e www
npx nx workbench-check www
npx nx e2e www
npx nx test production-reference
```

## Check a hosted release

Run `npx nx workbench-release-check www` from the repository root with Playwright Chromium installed. The check opens each standalone lesson, docs embed, docs launcher and blog embed in both frameworks at desktop and phone widths. It uses reduced motion, blocks replay API requests, and checks the first step, Inspect, highlighted code, desktop full-file round trip, position and player dimensions. It leaves autoplay and subsequent turns to the dedicated playback checks.

The default targets are `https://hashbrown.dev` and `https://workbench.hashbrown.dev`. For a paired deployment, set `DOCS_PRODUCTION_ORIGIN` and `NEXT_PUBLIC_WORKBENCH_ORIGIN` to the site and the workbench origin embedded by that site.

```sh
# Limit the run to two lessons and their placements.
WORKBENCH_LESSONS=tools,prose npx nx workbench-release-check www

# Send the sample prompts to the deployed model endpoints.
WORKBENCH_LIVE=1 npx nx workbench-release-check www
```

Live incurs provider usage. It runs sequentially on the first desktop placement of each provider-backed lesson per framework and surface. The check approves the sample interrupt and verifies completion and Live source. Debugging must return its deliberate 403 before a successful retry. All other requests must return a provider response. Scripted scenarios, QuickJS, local models and separate server setups stay in Replay. Use the local fixture suite for detailed turn and state assertions.

Review `dist/docs-workbench/release/report.json` for the origin pair, expected case count and results by path, SDK, width and lesson. A failure gives the command a nonzero exit status. Changed lesson IDs or a new teaching point should also update the actor and highlighted operation checked in `www/test/workbench-teaching.spec.ts`.
