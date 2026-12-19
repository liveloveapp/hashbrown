# Documentation examples

## Canonical conversation workbench

The React `Workbench.tsx` and Angular `workbench.ts` entry points share a player. Each framework renders its own results. The default Generative UI lesson uses Hashbrown UI chat, the `readContext` browser tool, a trusted streaming `SummaryCard` and explicit revision-checked plan acceptance.

The local server requires `OPENAI_API_KEY` and `OPENAI_MODEL` at startup. The nine scripted lessons use fixed inputs and run in the browser without sending any requests to a provider. Their browser tests and recordings can run without credentials.

```sh
npx nx workbench-serve www
```

Open `http://localhost:4370/` to use the saved framework. Run the docs on the same hostname (including `localhost` versus `127.0.0.1`) to share the choice across ports. The generic entry preserves the lesson and mode. Explicit `/react.html` and `/angular.html` links always open that framework.

The site and workbench share only the framework name through the `hb-sdk` preference cookie on hashbrown.dev. The site keeps its existing provider and backend preferences locally. If storage is disabled, a choice still applies to the open page and its full-workbench links.

The loopback server pins the system instruction, tool catalog, native UI response schema and output limit. It keeps credentials server-side. This development host is separate from the public website and does not expose an unrestricted hosted model endpoint.

For a custom prompt, open `/react.html?lesson=tools&mode=live` or `/angular.html?lesson=prose&mode=live`. Both lessons work with either framework. Replace the sample prompt and press Send. Tools proposes a two-step plan. Prose streams Markdown and can cite a URL you supply. Example and Replay use local recordings. Live sends the conversation and demo context to the configured model and may incur provider charges. Set `WORKBENCH_PORT` to change the local port.

The [guided lesson checklist](GUIDED-LESSONS.md) covers the six rollout waves in both frameworks. In a blog post, each guided recording starts once when its lower edge enters the viewport. Manual interaction or reduced motion keeps playback under reader control. Docs and standalone examples wait for Replay.

The bottom player captures actual requests, decoded AG-UI events, tool results, SDK-resolved props, completion and application snapshots. Playback reads those immutable frames; it never calls a tool, contacts the server or accepts a plan. Conversation sessions retain their own SDK history and application state in memory. Hiding a session cancels active generation and pauses playback. Refresh clears sessions.

```sh
npx nx workbench-build www
npx nx workbench-e2e www
WORKBENCH_LIVE=1 npx nx workbench-e2e www
```

The default browser check runs both SDKs with deterministic fixtures. For provider-backed chat, Live mode needs server credentials and uses the OpenAI adapter. The workbench displays `Test fixture` or `Live model` from the response header; reports and screenshots go to ignored `dist/docs-workbench/verification`. `WORKBENCH_RECORD=1` also captures browser video. A fixture recording must retain its fixture label.

`workbench-build` strictly compiles both framework sources, builds browser assets and bundles the Node server and verifier. The normal docs route-report target also runs the deterministic workbench checks. It never needs provider credentials in CI. Run recording/build targets sequentially because the checked examples share `dist/docs-quickstart/compiled`.

The earlier guide-specific examples below remain useful focused tutorials. New recordings should use this workbench so prompts, requests, partial output, rendered views and application changes share one teaching surface.

These are the complete files used in the React and Angular Quickstarts, conversation and workflow guides, Public endpoint, Threads, and JS Runtime. Guide tests compare published code blocks with checked files. `npx nx typecheck www` checks React/server types and Angular strict templates against the built packages.

`server/server.ts` is the Quickstart's local development endpoint. Provider credentials stay in its `.env` file, and frontend configuration demonstrates a same-origin proxy. The authenticated server pattern is composed separately through `createThreadApp` in `server/thread-app.ts` and the real OpenAI adapter `createProductionThreadApp` in `server/thread-server.ts`.

The production adapter keeps its API key, model, and output cap on the server. Supply the application's real identity/session verifier, atomic database repository, and shared admission control through dependency injection. The in-memory store in `server/thread-store.ts` is a local example. Neither supplies deployed identity, durable storage, or distributed admission limits.

The guide-specific `record-docs-*` recorders and their `docs-*-demo` targets were retired with their recordings. Current documentation media comes from `npx nx workbench-demo www` (see Canonical workbench lessons below).

## Check

```sh
npx nx typecheck www
```

The persistence example uses `SavedConversations.tsx` / `saved-conversations.ts` and the framework-specific `text-history.ts` files. It covers Message history and the Browser history recipe. Endpoint and thread examples use an in-memory store; the runtime example uses the real public React/Angular runtime APIs, a read-only basket host function, and prewritten scripts that run inside QuickJS. The runtime host handler validates untrusted arguments explicitly: its schemas describe the function contract but do not automatically validate arguments or results across the bridge. Host handlers retain host privileges outside QuickJS.

HTTP and repository unit tests cover identity and ownership checks, request limits, server-owned provider input, admission, stream failures, immutable snapshots, and atomic version conflicts. Text-history and server-history tests cover their respective transport/storage formats and failures.

Both persistence examples store supported completed text only. They do not persist canonical agent checkpoints, generated UI, tool history, shared state, or pending interrupt ownership. A thread ID does not restore history or authorize access by itself. Durable interrupted-workflow recovery remains separate application work.

## Typed lists and forms

`react/src/StructuredList.tsx` and `angular/src/app/structured-list.ts` use the shared `runtime/shopping-list.ts` schema and validator. Generate creates an independent draft conversation. Apply requires a fresh, settled, valid result and explicit user action; cancelled, failed, truncated and stale drafts never replace the applied list. Applied values live only in component state.

## Assisted interface recipes

`ProseDemo.tsx` / `prose-demo.ts` render the latest assistant string through Prose and open citation details without navigation. The parser finalizes when the stream ends, including a stop or error; that state alone does not establish a successful answer.

`PredictiveSuggestions.tsx` / `predictive-suggestions.ts` use independent structured completions. `runtime/predictions.ts` checks a fresh context ID, settled runtime and bounded catalog/reasons before offering explicit Accept/Dismiss actions. Those actions update local state without changing the completion input. Refresh clears accepted items.

`UiSelection.tsx` / `ui-selection.ts` select app-owned summary/list views with app-owned props and a manual fallback. `runtime/selection.ts` shares candidate metadata with `server/selection-server.ts`, which pins questions for the real TypeSafe route. That standalone local server requires server-only `TYPESAFE_API_KEY` and `TYPESAFE_MODEL` and listens on port 3001 instead of the separate Quickstart server. The docs show the `/api/decide` proxy/provider configuration.

## Decisions in Agents

`AgentDecisions.tsx` / `agent-decisions.ts` send explicit independent support requests to `/api/agent`. The checked `server/agent-routing.ts`, `agent-app.ts` and `agent-server.ts` pin a TypeSafe schema, validate input and order IDs, and use fixed read-only order/returns handlers. Server-only `TYPESAFE_API_KEY` and `TYPESAFE_MODEL` configure the real local endpoint. Hosted customer access requires application identity, ownership, authorization and request controls.

## Browser-native trip briefs

`runtime/local-models.ts`, `LocalModels.tsx` and `local-models.ts` provide explicit Prepare model / Generate locally / Cancel actions around the real `experimental_chrome` transport. The small schema extracts a destination and day count; only a fresh, successful, complete, bounded response becomes a ready preview. Preparation owns and destroys its temporary download session, including late cancellation. Generation owns separate transport sessions and rejects implicit downloads. No backend, API key, hosted fallback or new dependency is needed.

## Streaming JSON parser

`react/src/JsonParserDemo.tsx` / `angular/src/app/json-parser-demo.ts` parse
finite local JSON supplied by an owned timer. No weather service, provider key,
or model is used. Final success requires source EOF, parser completion and
validation of the complete original JSON; partial typed values are previews.

## Generative UI chatbot

`LightChatbot.tsx` / `light-chatbot.ts` use `runtime/light-chatbot.ts` for a
simulated Desk light. The real browser tool reads its current brightness. A
trusted proposal component waits for successful completion and an explicit
Apply action; a follow-up reads the updated state. Changes remain in browser
memory and reset on refresh. No real device is controlled.

## Canonical workbench lessons

Both frameworks offer 37 lessons on the shared host. Production recovery is the 38th lesson and uses a dedicated TypeScript/Postgres server for Live.

- `?lesson=generative-ui`: real UI-chat, trusted SummaryCard, streamed props.
- `?lesson=tool-grouping` groups successful server lookups and keeps the failed order visible with its error.
- `?lesson=sources-attribution` deduplicates sources by ID and retains every provider attribution with its answer.
- `?lesson=subagents` associates two Returns calls with their replies by run ID even when the second finishes first.
- `?lesson=http-retries` honors a one-second Retry-After response on HTTP 429. A six-second wait exceeds the retry budget in the alternate Live scenario.
- `?lesson=custom-schema` uses `s.custom()` to check a pickup window after `s.dateTime()` converts both timestamps to dates.
- `?lesson=schema-interop` compares the same pickup windows and timestamp inputs in Skillet, Zod and ArkType.
- `?lesson=conversation-recovery` resolves a pending browser tool call from a carrier record without issuing a second label.
- `?lesson=expose-markdown` streams a Markdown prop into an application-controlled renderer.
- `?lesson=provider-code-execution` displays a scripted Code Interpreter call, its output and CSV metadata without running Python.
- `?lesson=tools`: the same conversation, initially focused on requests and readContext.
- `?lesson=structured-output`: real structured-chat, plain title/steps data, application-owned rendering.
- `?lesson=streaming`: partial title text and resolved step values.
- `?lesson=schemas`: exact response contract and preview validation.
- `?lesson=decisions`: complete typed next-action choices and confidence.
- `?lesson=debugging`: deliberate local HTTP 403, same-conversation retry, captured response evidence.
- `?lesson=request-transformation`: actual mapped provider options, public workspace policy, and sanitized callback traces.
- `?lesson=prose` resolves a citation in the first response and retains partial Markdown when the follow-up stops.
- `?lesson=predictions`: fresh context snapshots, catalogue proposals, explicit acceptance/dismissal.
- `?lesson=ui-selection`: whole candidate decisions, app-owned views and manual control.
- `?lesson=first-plan`: one tool-free UI request and a trusted preview, without an application write.
- `?lesson=conversation`: two plain-text turns, retained messages, and request identities.
- `?lesson=system-instructions`: browser declaration and public server policy observed at provider mapping.
- `?lesson=shared-state`: explicit state replacement and actual agent state updates.
- `?lesson=activities`: actual agent progress with SDK links and fresh activity IDs.
- `?lesson=interrupts`: whole approval batches and same-turn resume.
- `?lesson=message-history`: keep completed text, clear/restore actual SDK messages, inspect follow-up context.
- `?lesson=save-text-conversations`: explicit two-slot saves, refresh, load validated text into a new runtime.
- `?lesson=ui-kits` shows the registered components and two accepted revisions.
- `?lesson=ui-chatbot` follows a proposal with a read of the accepted plan.
- `?lesson=agent-decisions` follows routing decisions to their handlers.
- `?lesson=json-parser` tracks incremental parsing and final validation.
- `?lesson=natural-forms` separates reviewing a draft from applying it.
- `?lesson=javascript-runtime` follows QuickJS calls, failures and recovery.
- `?lesson=local-models` shows explicit preparation and on-device inference.
- `?lesson=public-endpoint` and `?lesson=server-threads` use the loopback server for Live.
- `?lesson=production-recovery` opens the separate recovery example.

Every turn opens on step one. **Inspect** replaces the steps with evidence for the current frame. **Source** shows a short example of the SDK call, application logic or template for the step. These examples omit imports and surrounding setup. **Full file** opens the actual implementation at the corresponding lines. Selecting a lesson opens a fresh page without sending a model request. The recorder and diagnostic checks use `&mode=debug` for direct access to the raw event timeline.

The recorder verifies each selected lesson in both frameworks, then encodes MP4/WebM with ffmpeg and publishes the captures, posters, result screenshots, measured captions and transcripts. Each recording retains its source and phase times in `dist/docs-workbench/captures/<run-id>`. Run recording and compilation targets sequentially.

For example, this subset uses scripted browser events and requires no provider credentials.

```sh
WORKBENCH_LESSONS=sources-attribution,provider-code-execution npx nx workbench-demo www
```

## Streaming, schemas and decisions in the workbench

`?lesson=streaming` selects the shared schema with a streaming title and array.
`?lesson=schemas` opens the exact selected contract in Schema, with preview
validation kept separate from completion and explicit acceptance.
`?lesson=decisions` mounts actual `useDecision` / `decisionResource` clients.
The application supplies a fixed plan; TypeSafe selects record/review/clarify.
A completed fresh choice at confidence >=0.75 can be explicitly used. Low
confidence, errors and cancellation preserve state and offer manual review.
Decision responses arrive as whole JSON, not generated streaming text.

The decision route additionally needs server-only `TYPESAFE_API_KEY` and
`TYPESAFE_MODEL` (the recordings pin `jev-1.14.0`). Missing decision credentials
return 503 without preventing the OpenAI lessons from running. The server fixes
the plan, system policy, schema and question options, bounds prompts/revisions,
and propagates cancellation.

Use `WORKBENCH_LESSONS=streaming,schemas,decisions npx nx workbench-demo www` to
record this batch with both providers configured. The recorder verifies partial
visible title text, completed-only acceptance, exact plan revision semantics,
typed decisions/confidence, explicit selection and inert synchronized replay.
Decision media require TypeSafe provider provenance and have separate captions
that never describe decisions as streaming. Existing recordings are preserved
unless selected. Each capture/report lives in a unique ignored run directory.

Recording presentation: the new OpenAI streaming/schema captures pace unchanged provider events at 20 ms so browser batching does not hide previews. This is disclosed in the media notes and walkthroughs. The normal demo host adds no delay; complete TypeSafe decisions are not paced as streams.

## Debugging and request transformation in the workbench

`?lesson=debugging` starts with the local **Deny requests for this demo** switch
enabled. Its HTTP 403 happens before provider invocation, has `demo-failure`
provenance, and does not model authentication. Clear the switch and resend in the
same conversation to recover through the real UI-chat SDK. Captured HTTP status,
URL, source and fixed public denial detail remain available when replay selects
the failed turn. Changing the switch does not request or write application state.

`?lesson=request-transformation` opens Transform. The shared OpenAI adapter
callback observes actual mapped options and appends fixed public workspace
instructions. A sanitized `workbench.request-transformation` custom event records
before/after fields and preservation checks. Input messages, headers and keys
are omitted. Required context failures fail closed; stop/disposal closes the
underlying provider iterator. Neither transformation nor replay accepts a plan.

Use `WORKBENCH_LESSONS=debugging,request-transformation npx nx workbench-demo www`
with server-only OpenAI credentials to record this batch. Each framework has its
own recording, captions, transcript, poster and result screenshot. The debugging
walkthrough identifies its intentional local failure separately from successful
provider turns. Unchanged OpenAI events are paced for filming and footage uses
half-speed timing; the normal host adds no delay. Reports and originals remain
in each unique ignored capture directory.

### Canonical recipe lessons

The same workbench also hosts three recipe lessons in each framework:

| Lesson                 | Query                  | Actual API and boundary                                                                                    |
| ---------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| Prose                  | `?lesson=prose`        | Text chat and the real SDK Markdown renderer; reference inspection does not change the plan.               |
| Predictive suggestions | `?lesson=predictions`  | Structured completion for a fresh context snapshot; only explicit acceptance applies a known action.       |
| UI selection           | `?lesson=ui-selection` | UI decision candidates over TypeSafe; app-owned views and props, confidence threshold and manual fallback. |

Run `WORKBENCH_LESSONS=prose,predictions,ui-selection npx nx workbench-demo www`
with both providers' existing server credentials and exact model settings.
The recorder uses separate real Angular and React captures. OpenAI text and
completion events may be paced only for filming; TypeSafe decisions arrive whole.
Replay reads immutable frames, never repeats a request or action, and disables
handlers while rendering the captured Markdown or trusted view registry.

All 37 hosted lessons (74 framework paths) are covered by `npx nx workbench-e2e www`.
The optional selected-lesson filter is also available for local verification.

### Canonical onboarding

The `first-plan`, `conversation`, and `system-instructions` lessons add the first
learning steps without changing the existing lesson default. First-plan exposes a
read-only workbench card. The standalone Quickstart uses the same SummaryCard
contract with a checkbox per step in PlanCard. FirstPlanApp and first-plan-main
are the standalone client entry points. Older WelcomeCard/App entry points remain
for legacy fixtures.
ConversationBasics supplies the minimal text example. The workbench wraps those
contracts in its inspector and capture timeline.

Plain-text onboarding uses no tools or UI schema. The Instructions view compares
captured browser configuration with the fixed public policy observed from actual
mapped provider input. It is not an authorization mechanism. Recording only these three uses
`WORKBENCH_LESSONS=first-plan,conversation,system-instructions npx nx workbench-demo www`.
The six new canonical media IDs each have MP4/WebM, poster, result image, measured
captions and walkthrough. Preserve unique capture reports; no SDK release.

### Canonical workflow lessons

`shared-state`, `activities`, and `interrupts` use text chat in both frameworks.
The local agent explicitly maps validated shared state into provider context and
wraps actual streamed model text with state, activity, and approval protocol events.
`setState` is a full local replacement and does not generate. Activities report
context validation and provider completion, not execution of the plan steps.
Interrupts asks two boolean approvals. A whole batch resumes the same user turn;
a later ordinary turn creates a fresh batch. Denial/cancellation does not delegate.
The bounded, five-minute, process-local approval store is demo infrastructure,
not production authentication or durable recovery. Replay captures SDK observations
and application form drafts separately and never submits historical decisions.

Record only this batch with `WORKBENCH_LESSONS=shared-state,activities,interrupts`
and `npx nx workbench-demo www`. The six live recordings use OpenAI; they do not
require TypeSafe. Fixture verification remains labelled `test-fixture`.

### Canonical text history lessons

`message-history` and `save-text-conversations` use actual text chat with no tools
or UI schema. The first keeps a completed in-memory projection and replaces the
SDK transcript explicitly. The second saves Lighthouse and Harbor to independent
browser keys. Selecting a slot does not load or send; saving requires a successful
completed stop. Invalid/unknown storage remains untouched until explicitly cleared.
The format is bounded to 40 messages, 2,000 characters each and 64,000 UTF-8 bytes.
It omits IDs and canonical checkpoint data. Storage failure preserves live chat.

Record these four paths with
`WORKBENCH_LESSONS=message-history,save-text-conversations npx nx workbench-demo www`.
History makes two provider calls; saved text makes three across independent live
runtimes and a hard refresh. The post-refresh timeline captures only the new page.
Replay never calls a provider, replaces live messages or writes storage. Each
recording has both codecs, captions, poster, result and walkthrough. Keep raw
captures; no SDK release.

### Canonical server conversations

Open `?lesson=server-threads` or `?lesson=public-endpoint` in either framework host.
Start a local demo session, load a provisioned Lighthouse/Harbor thread, and send
through actual Hashbrown text chat. Saves are explicit successful completed text,
with the strict shared codec and owner-scoped atomic version checks. A competing
ordinary HTTP write produces a genuine stale-version 409 without overwriting
unsaved client messages. Reload is explicit.

The endpoint lesson records an anonymous 401, an authorized real stream, and a
foreign-owner 404 before provider work. The HttpOnly local session and process
memory repository are teaching integrations, not production authentication or
agent checkpoints. They survive browser refresh only while the server lives.
Replay follows immutable safe HTTP operations and SDK observations without
requests or writes; a refreshed page does not reconstruct the old stream.

Record with `WORKBENCH_LESSONS=server-threads,public-endpoint npx nx workbench-demo www`
and existing server-only OpenAI credentials/model. Four framework-specific
recordings have both codecs, captions, poster, result and text walkthrough.

### Canonical agent decisions, JSON parsing and forms

Use `?lesson=agent-decisions`, `?lesson=json-parser`, or `?lesson=natural-forms`.
Agent text chat calls server-owned TypeSafe routing and fixed read-only handlers;
decisions arrive whole and handler text is application output. Parser and forms
use actual text chat plus direct useJsonParser/injectJsonParser over raw OpenAI
JSON. Source completion, parser completion and original JSON validation remain
independent. Forms reviews a fresh valid draft into editable fields; explicit
Apply validates current source, turn, revision and reviewed values once.

Record `WORKBENCH_LESSONS=agent-decisions,json-parser,natural-forms npx nx workbench-demo www`
with existing server-only OpenAI/TypeSafe credentials and exact models. Six
framework-specific captures disclose unchanged-event pacing and half-speed footage.
Replay is read-only. Legacy standalone examples and media remain independent.

## Canonical UI kits and chatbot

The `ui-kits` and `ui-chatbot` lessons use actual framework kits and UI chat. Both capture the normalized registry, serialized schema and selected component. Only explicit, validated acceptance changes the application plan; PlanReading is read-only. Separate Angular and React recordings use real OpenAI output.

## Canonical JavaScript runtime

`?lesson=javascript-runtime` uses native framework Hashbrown QuickJS APIs against
the same application-owned two-step plan. Visible scripts estimate 30 and 20
minutes, then demonstrate browser/host failures and recovery. No model or API key
is needed. Code, actual host calls and outcomes are immutable captured values;
playback performs no execution or writes. The plan stays at revision zero.

The two `canonical-workbench-javascript-runtime-{react,angular}` recordings use
actual execution, both codecs, measured captions, poster/result and transcripts.
Record with `WORKBENCH_LESSONS=javascript-runtime npx nx workbench-demo www`.
Legacy basket sources and media remain for old links and independent checks.

## Canonical local models

`?lesson=local-models` prepares a browser-native model explicitly, then runs real
framework structured chat over `experimental_chrome`. Requests shows LOCAL
Chrome Prompt API, actual envelopes/events and native metadata; it does not
fabricate HTTP status. Original JSON, successful current stream completion and
explicit acceptance guard each application revision. Replay prepares nothing,
opens no native sessions, prompts nothing and writes no application state.

`canonical-workbench-local-models-{react,angular}` contains separate actual native
recordings with both codecs, measured captions, posters/results and transcripts.
Unlike the hosted recordings, footage runs at actual speed with reading pauses.
The existing dedicated test profile uses requested v4 configuration and must
already report available; recording starts no model download and no hosted call.
`WORKBENCH_LESSONS=local-models npx nx workbench-demo www` records locally only.
CI uses clearly labelled native API fixtures. Legacy trip examples remain.

### Demo day quickstarts

The public React and Angular guides use the standalone clients in this folder.
Keep the manual snippets in sync with the corresponding source files. The
first-component tests compare them verbatim. The read-only workbench has its
own PlanCard so its captured examples and acceptance controls stay independent.

Each source ZIP in `www/public/quickstart` has a frontend, a sibling
`plan-server`, npm lockfiles and a README. To refresh one, extract into a clean
directory. Copy the client, card, entry point (as main), proxy and server into
the corresponding projects. Keep the link to `/chat.css` in each HTML head and the
starter-only share-result helper and optional feedback controls. Copy
`www/public/quickstart/chat.css` to the client's `public/chat.css` and
`starter/demo.mjs` to the client root. Archive source files, configuration,
lockfiles, README, .gitignore and .env.example only. Never include .env,
node_modules, local caches or build output.

Verify the extracted archive with Node 24 and npm. In the frontend folder,
run `npm ci` and `npm run demo`. The loopback server on port 4310 serves
the production frontend and two scripted AG-UI replies. It sets the SDK
telemetry opt-out before app startup and hides the optional sharing controls.
Check the first item before the follow-up. The original card should keep its
checkmark and the offline plan should have two unchecked boxes. Test the
separate development-server path with the README instructions too.

The quickstart-chat recordings use that scripted mode at 760 × 640. Each
framework has its own MP4, WebM, poster, timed captions and descriptive text in
`www/public/video/docs`. Record actual client interactions and update all five
when the UI or scenario changes. The workbench media is separate.
