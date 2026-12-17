---
title: 'Tool Calling: Hashbrown React Docs'
meta:
  - name: description
    content: 'Give a model focused access to current application data through tools.'
---

# Tool calling

A tool is an application function a model can ask to call. Its name, description, and argument schema tell the model when to use it. Your handler supplies the actual result, and the model can use that result in its next request.

Use tools when an answer depends on current application data or a checked action. A model cannot infer today’s inventory from its training data. Give it a focused way to read inventory instead of pasting every product into every prompt. Keep reads separate from writes so a useful lookup does not also change application state.

<hb-diagram diagram="concept-tools-round-trip"> </hb-diagram>

## Give the assistant a current value

Use the endpoint and client configuration from the [Quickstart](/docs/react/start/quick). Render the component below inside the existing `HashbrownProvider`.

Here the application owns a selected book. The read-only tool returns that selection when the model needs it. Returning a detached value keeps the tool result focused; no workbench store or recording helper is needed.

```tsx
import { useChat, useTool } from '@hashbrownai/react';

export function ReadingAssistant() {
  const selectedBook = 'Pride and Prejudice';
  const readSelectedBook = useTool({
    name: 'readSelectedBook',
    description: 'Read the title of the book currently selected in the app.',
    handler: async () => ({ title: selectedBook }),
    deps: [selectedBook],
  });
  const chat = useChat({
    system:
      'Use readSelectedBook before answering questions about the selected book.',
    tools: [readSelectedBook],
  });
  return (
    <main>
      <button
        type="button"
        disabled={chat.isLoading}
        onClick={() =>
          chat.sendMessage({
            role: 'user',
            content: 'Who wrote the selected book?',
          })
        }
      >
        Ask about this book
      </button>
      {chat.error && <p role="alert">The request failed.</p>}
      {chat.messages.map((message, index) =>
        message.role === 'assistant' ? (
          <p key={index}>
            {typeof message.content === 'string'
              ? message.content
              : JSON.stringify(message.content)}
          </p>
        ) : null,
      )}
    </main>
  );
}
```

The model chooses whether to call a tool; the system instruction makes the lookup part of this feature’s expected behavior. For tools that accept arguments, add a `schema`. Forward the handler’s `AbortSignal` to cancellable I/O. Enforce access to remote data on the server even when the browser tool initiates the lookup.

## Validate tool arguments

What time does a 30-minute appointment end? The model can give us a start time as a string. I'd like to work with a `Date` in my handler.

```ts
import { s } from '@hashbrownai/core';
import { useTool } from '@hashbrownai/react';

export function useEndTime() {
  return useTool({
    name: 'endTime',
    description: 'Calculate the end of a 30-minute appointment.',
    schema: s.object('Appointment', {
      start: s.dateTime('Start time with a time zone'),
    }),
    handler: async ({ start }) => {
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      return { end: end.toISOString() };
    },
    deps: [],
  });
}
```

Suppose the model sends `{"start":"2026-12-17T09:00:00-08:00"}`. Hashbrown checks the completed arguments and passes a `Date` to the handler. The handler returns `{"end":"2026-12-17T17:30:00.000Z"}`. Look at `toolCall.args.start` in the conversation and you'll still see the original string, including the offset.

While the call is pending, `args` can be `null` or incomplete. Wait for the call to finish before reading all the fields. Restoring a conversation doesn't run the validator or the handler again.

What if the model leaves off the time zone? Hashbrown skips the handler and rejects the call. When `toolCall.status === 'done'` and `toolCall.result.status === 'rejected'`, check whether `toolCall.result.reason instanceof Chat.ToolValidationError`. Import `Chat` from `@hashbrownai/core`. Its `issues` include field paths such as `['start']`. The model sees the original arguments and the message `Invalid tool arguments.` The issue details stay local. Treat rejected arguments as untrusted.

If you already have a Standard Schema validator, pass it as `validator` alongside a Skillet `schema`. It receives the finalized fields, including any nested transforms. Choose one validator for the root. Keep validators free of side effects. Hashbrown checks cancellation again before invoking the handler. In React, include changing schemas, validators and handler dependencies in `deps` so they update together.

A successful check tells us the arguments have the right shape. Your server still needs to authorize the operation and validate any tools it executes.

## Explore it in the workbench

For a [two-step plan](/docs/react/start/workbench), the model needs to know what the user has already accepted. The browser exposes `readContext` as a read-only tool. The server controls the tool declaration, response schema, and credentials.

<hb-workbench lesson="tools">
</hb-workbench>

### Read application state

`useTool()` describes a function the model can call. This handler reads the current application snapshot.

<hb-code-example header="react/src/Workbench.tsx" moment="tool-readcontext-1">

```ts
const readContext = useTool({
  name: 'readContext',
  description:
    'Read the current accepted plan and application revision. This tool never changes state.',
  handler: async () => {
    const result = store.getSnapshot().application;
    store.record('tool', { name: 'readContext', result });
    return result;
  },
  deps: [store],
});
```

</hb-code-example>

The React version uses `deps` to keep handler dependencies current; the Angular version reads the session store inside its handler. Both pass this tool in the `tools` collection supplied to `useUiChat()`.

### How the tool result changes across turns

On the first turn, the handler returns `revision: 0` and `plan: null`. Hashbrown sends the result to the model in a continuation of that same turn. The model can now propose a plan.

Accepting the proposal saves revision `1`. On the next turn, the browser returns the accepted plan and its revision, including any changes since the previous request.

### Keep reads and writes deliberate

A handler runs when the model calls it. Keep a read like `readContext` separate from a write like accepting the plan. A schema describes values; application code decides whether an action is allowed.

The workbench checks the current turn, application revision, successful completion, and plan rules before accepting. A cancelled or failed response cannot be accepted.

For a remote write, enforce identity, authorization, and validation on the server. See [Securing a public endpoint](/docs/react/recipes/public-endpoint).

### Tool options and arguments

This tool needs no arguments. Add `schema` when the model must supply values. For a Skillet schema, pass a Standard Schema `validator` alongside it or put the check in `s.custom()`. Choose one place to validate the root. Pass the provided `AbortSignal` to any asynchronous work that supports cancellation.

<a id="usetooloptions"></a>

#### Options for `useTool()`

| Option        | Type                   | Required | Description                                        |
| ------------- | ---------------------- | -------- | -------------------------------------------------- |
| `name`        | `string`               | Yes      | The name of the function that the LLM will call    |
| `description` | `string`               | Yes      | Description of what the function does              |
| `schema`      | `s.SchemaInput`        | No       | Schema defining the function arguments             |
| `validator`   | `s.StandardSchemaV1`   | No       | Check and transform a completed Skillet value      |
| `handler`     | `Function`             | Yes      | The function to execute when called                |
| `deps`        | `React.DependencyList` | Yes      | Dependencies for the schema, validator and handler |

---

<a id="schema-inputs"></a>

#### Schema Inputs

If the model can request more than one operation, use an object with a required `request` property containing [`s.anyOf()`](/docs/react/concept/schema#choose-a-branch-with-a-union). Skillet validates the selected operation before calling your handler once. A union at the root of the tool parameters fails on some providers.

Hashbrown checks completed arguments against a Skillet schema before calling your tool handler. Choose how to describe those arguments.

- **Skillet** gives you typed arguments and explicit streaming markers.
- **Standard JSON Schema** supplies the input shape. Use a strict object with all fields required. Hashbrown runs the converted Skillet checks. If the library also implements Standard Schema, Hashbrown automatically runs its validator and passes its output to the handler. A converter alone gives the handler the checked input shape. See [Using Zod](/docs/react/recipes/using-zod) and [Using ArkType](/docs/react/recipes/using-arktype).
- **Raw JSON Schema** describes the tool to the model. The local tool executor skips Skillet validation for raw objects. Wrap a supported definition in [`s.fromJsonSchema()`](/docs/react/concept/schema) to enable that check, or validate the arguments yourself.

---

<a id="api-reference"></a>

#### API Reference

<hb-next-steps>
  <hb-next-step link="/api/react/useTool">
    <div>
      <hb-code />
    </div>
    <div>
      <h4>useTool() API</h4>
      <p>See the hook signature</p>
    </div>
  </hb-next-step>
</hb-next-steps>

---

##### Handler Signatures

`Chat.Tool<Name, Args, Result, HandlerArgs>` separates recorded JSON (`Args`) from validated input (`HandlerArgs`). The fourth type defaults to `Args` for existing tools. Let `useTool()` infer both types. For a standalone schema, use `s.InferToolInput<typeof schema>` to get the handler argument type. If you supply a separate `validator`, let the SDK infer its output from both options.

<hb-code-example header="handler">

```ts
handler: (input: HandlerArgs, abortSignal: AbortSignal) => Promise<Result>;
```

</hb-code-example>

If your tool has no arguments, the handler receives just the signal.

<hb-code-example header="handler">

```ts
handler: (abortSignal: AbortSignal) => Promise<Result>;
```

</hb-code-example>

---

### Server-Executed Tool Calls

Not every tool the model calls runs in the browser. An agent server can
execute its own tools and stream only the call and its result to Hashbrown.
Those calls appear on the assistant message as `serverToolCalls`, a
display-only list that Hashbrown never executes. Each entry carries the tool's
`name`, its `toolCallId`, a `status`, and `args`: the arguments resolved so
far, growing as the server streams them, or `null` before any JSON has parsed.

| Status       | Meaning                                                    |
| ------------ | ---------------------------------------------------------- |
| `inProgress` | Argument deltas are still arriving; `args` may be partial  |
| `executing`  | The arguments are complete; the server is running the tool |
| `complete`   | The server reported the tool's `result`                    |

Server calls also describe themselves. These fields are optional, and a server
sends only the ones it knows:

| Field              | Meaning                                                                             |
| ------------------ | ----------------------------------------------------------------------------------- |
| `outcome`          | How the call ended: `success`, `failure`, `denied` or `cancelled`                   |
| `label`            | A short, human-readable description of what the call is doing or did                |
| `icon`             | A generic icon name, such as `search`                                               |
| `kind`             | `provider` when the model provider ran the tool, `server` when the agent server did |
| `builtin`          | The provider built-in tool, such as `web_search`                                    |
| `queries`          | The queries the call ran, such as search terms                                      |
| `sources`          | The sources the call produced: `id`, `kind`, `title`, and optionally `href`         |
| `error`            | Why the call failed: `{ message, code? }`                                           |
| `timing`           | `{ startedAt, settledAt? }` in epoch milliseconds                                   |
| `parentToolCallId` | The id of the tool call that spawned this one                                       |

`status` stays `inProgress`, `executing` or `complete`, and a settled call is
always `complete`. `outcome` says how it ended:

| Outcome     | Meaning                                                         |
| ----------- | --------------------------------------------------------------- |
| `success`   | The call completed                                              |
| `failure`   | The call failed; `result` is rejected with `{ message, code? }` |
| `denied`    | The call was not allowed to run                                 |
| `cancelled` | The call was cancelled before it finished                       |

A `provider` call is never dispatched to a client tool, even one with the
same name.

<a id="the-b4.step-contract"></a>

#### The `b4.step` Contract

An AG-UI server describes its tool calls by sending a `b4.step` step record
(version `1`) in one of two carriers: the `metadata['b4.step']` key on the
tool-call events, or a `CUSTOM` event named `b4.step`. Hashbrown merges the
records into the matching `serverToolCalls` entry, so any server that emits
`b4.step`, such as a [B4.run](https://b4.run/docs/ag-ui) agent, has its steps
appear automatically, with no client code to add. Servers that do not emit it
keep working: the fields are simply absent.

<a id="display-tool-steps"></a>

#### Display Tool Steps

In the [order lookup example](https://workbench.hashbrown.dev/react.html?lesson=tool-grouping), the first two `lookupOrder` calls succeed. The third times out. The interface groups the successful calls and keeps the timeout next to the affected order.

`getServerToolCallLabel` and `groupServerToolCalls` provide pure display data.
They render no components and preserve original calls and sources. Application
callbacks override producer labels; missing or invalid wording falls back to a
bounded lifecycle label without exposing arguments or results.

```ts
import {
  getServerToolCallLabel,
  groupServerToolCalls,
  type ServerToolCallLabelOverrides,
  type UiAssistantMessage,
} from '@hashbrownai/react';

const labels: ServerToolCallLabelOverrides = {
  lookup: {
    label: (call) =>
      call.status === 'complete' ? undefined : 'Checking context…',
    group: (calls) => `Checked context ${calls.length} times`,
  },
};

function stepRows(answer: UiAssistantMessage<never>) {
  return groupServerToolCalls(answer.serverToolCalls ?? [], {
    labels,
    exclude: ['task', 'writeTodos'],
  }).map((row) => ({
    item: row,
    label:
      row.kind === 'group' ? row.label : getServerToolCallLabel(row, labels),
  }));
}
```

Only adjacent successful, complete calls with matching name, kind, built-in,
provider identity, and parent call can group. Open, failed, denied, cancelled,
or excluded calls remain individual rows and break groups. The exclusions above
are application policy: no tool names are hardcoded by the helper. Groups keep
all original calls, and collect sources by ID with the first occurrence winning.

`formatDuration`, `noFlashRemaining`, `NO_FLASH_MS` (300 ms), and
`ELAPSED_TICK_MS` (one second) are also available from
`@hashbrownai/react`. These are optional caller presentation policy.
`noFlashRemaining(startedAt, now)` computes a remaining delay; it never reads a
clock, starts a timer, hides a row, or discards calls. Both timestamps must use
the same clock. Skip the delay for restored history or unknown timing. If your
application refreshes elapsed labels, it owns the clock and scheduling; the
one-second constant does not install a timer. `formatDuration(undefined)` leaves
unknown duration unknown. See [turn summaries](/docs/react/concept/activities#derive-a-work-summary) for explicit turn-clock options.

<a id="citations"></a>

#### Citations

When the answer cites its sources, the assistant message carries `citations`.
Each citation's `sourceId` is the `id` of a source on one of the message's
server tool calls, or of the message's own `sources`. Alongside `quote`, a
citation may carry `block` and, only when the provider gives true offsets,
`start` and `end`. Some providers also require an `attribution` to be shown
with the answer; each one has `mustRender: true`, so show it unmodified. Show
citations clearly and make them clickable.

Collect turn sources separately from required provider attribution:

```ts
import {
  groupTurns,
  collectTurnSources,
  collectTurnAttributions,
  type UiChatMessage,
} from '@hashbrownai/react';

function answerAnnotations(messages: readonly UiChatMessage<never>[]) {
  return groupTurns(messages).map((turn) => ({
    sources: collectTurnSources(turn),
    attributions: collectTurnAttributions(turn),
  }));
}
```

`collectTurnSources` walks assistants in order, visiting each answer's own
sources before its server-call sources. It deduplicates by ID and preserves the
first original source object. `collectTurnAttributions` keeps separate records
for every attribution, including duplicates, with the owning
`assistantMessageId`. Render each required attribution beside that answer,
unmodified, at full width, without link tracking. Preserve provider HTML and
widget tokens verbatim. Use trusted provider/backend data and the provider's
supported rendering integration; the collector does not sanitize, interpret,
or authorize markup.

Two answers about the same return can share a source. The policy appears once
in the turn’s source list, while the repeated provider suggestion stays beside
each answer.

See [Sources and attributions](/docs/react/concept/sources-attribution) for the two-answer example.

Because `args` resolve progressively, a component can paint from a server
call before it finishes, the way it does for streaming text.

<hb-code-example header="server tool calls">

```tsx
export function Answer({ message }: { message: UiAssistantMessage<never> }) {
  return (
    <>
      {message.serverToolCalls?.map((call) =>
        call.name === 'render' && call.args ? (
          <Draft key={call.toolCallId} args={call.args} />
        ) : null,
      )}
      {message.ui}
    </>
  );
}
```

</hb-code-example>

Tools you register with @hashbrownai/react!useTool:function keep appearing in
`toolCalls` exactly as before; only calls with no matching client tool land in
`serverToolCalls`.

---

### Next steps

Read the [complete React client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/react/src/Workbench.tsx), or see the [workbench implementation](/docs/react/start/workbench). Continue with [Structured output](/docs/react/concept/structured-output) to use the same tool with typed plan data, or [Generative UI](/docs/react/concept/components) to focus on the trusted component.

### Connect tools to native subagents

Native [AG-UI subagents](https://docs.ag-ui.com/concepts/subagents) can expose which invocation requested a tool and which invocation produced its result. Import `SubagentRun` from `@hashbrownai/react` to type the records exposed by the chat's `subagents` property (a readonly array in React, a signal of a readonly array in Angular). Plain, structured, and UI chat share this projection; see [Activities](/docs/react/concept/activities#follow-native-subagent-invocations) for reactive grouping examples and lifecycle states.

```ts
import type { SubagentRun, UiChatMessage } from '@hashbrownai/react';

function callsRequestedBy(message: UiChatMessage<never>, run: SubagentRun) {
  return message.role === 'assistant'
    ? (message.serverToolCalls ?? []).filter(
        (call) => call.subagentRunId === run.subagentRunId,
      )
    : [];
}
```

An assistant message's `subagentRunId` identifies its producer. Each projected tool call's `subagentRunId` identifies the requester; `resultSubagentRunId` independently identifies the result producer. A child can request a tool that the parent or another child executes. When a result exists and `resultSubagentRunId` is absent, its producer is the parent; do not inherit the requester's ID. An absent result is not evidence that the parent executed anything. Compare opaque IDs directly, including empty strings.

The producer supplies `parentSubagentRunId`, `parentToolCallId`, and `parentMessageId` when it can link the child to its enclosing invocation, spawning call, and message. Reusable names are labels, not invocation IDs. Hashbrown does not orchestrate these agents, infer tool success from a child finishing, or create per-child shared state. A child error does not settle tool outcomes or fail the whole run.

Suspended children can appear as `awaiting`; approval handling still belongs to `pendingInterrupts` and `resume()`. A resume acknowledgement resolves the answered waits without proving tool execution or child completion, even if a subsequent continuation uses a new ID or fails. Native snapshots retain message/result provenance; restored lifecycle details are unknown unless explicit retained interrupts establish a wait.
