---
title: 'Persist and Resume Threads: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Persist owner-scoped conversation text with atomic version checks and explicit conflict recovery.'
---

# Persist and Resume Threads

A server-owned thread stores a conversation under an authenticated owner. Use it when history must survive a browser refresh, be available on another device, or participate in server-side access control. The thread ID identifies a record; loading and authorizing that record remain application operations.

Here, resuming means loading completed text and sending a follow-up. To resume a paused approval or recover native tool history, use [Interrupt and resume](/docs/angular/concept/interrupt-and-resume) and the [durable recovery reference](/docs/angular/platform/b4run).

Let’s save completed text with an expected version. When two clients edit the same conversation, the version check preserves the unsaved conversation and exposes the conflict instead of silently overwriting another client’s work.

<hb-diagram diagram="recipe-thread-version-conflict"> </hb-diagram>

## Save with an expected version

This application helper uses the same HTTP shape as the checked thread endpoint; it is not a Hashbrown storage API. It assumes an authenticated same-origin session, an owner-scoped server record, a bounded completed-text validator, and atomic compare-and-swap in the repository.

```ts
export type TextMessage = { role: 'user' | 'assistant'; content: string };

// Call from an explicit Save action after validating completed text.
export async function saveThread(
  id: string,
  expectedVersion: number,
  messages: readonly TextMessage[],
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(`/api/threads/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'same-origin',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedVersion, messages }),
  });
  if (response.status === 409)
    throw new Error(
      'The thread changed. Keep your draft and reload explicitly.',
    );
  if (!response.ok) throw new Error(`Save failed (${response.status})`);
  return response.json(); // Validate the response before adopting its version or messages.
}
```

Load the snapshot through an authenticated GET, validate its ID, nonnegative integer version, and bounded text messages, then create the chat with its thread ID and restore the validated assistant-ended history. See [Message history](/docs/angular/concept/message-history) for the actual framework setters. A `threadId` alone does not retrieve history. Guard asynchronous loads so a late response cannot replace a different selected conversation.

On Save, capture the loaded version and completed messages together. Adopt only a validated successful response. A `409` preserves the unsaved client conversation and offers explicit reload; do not automatically retry the old write. The server must repeat validation and authorize every read and atomic update using the verified owner. A browser refresh, text snapshot, and durable paused-agent checkpoint are different persistence requirements.

## Explore it in the workbench

The [local server](/docs/angular/start/workbench#run-the-example) keeps completed text for each thread in process memory. The messages survive a browser refresh. A server restart discards them, so production deployments need durable storage.

<hb-workbench lesson="server-threads">
</hb-workbench>

If two clients load Lighthouse at the same version, only the first save succeeds. The second receives HTTP `409` and keeps its unsaved conversation until the user decides whether to adopt the newer version. A saved text exchange cannot restore a paused agent checkpoint.

## Keep identity and history separate

A thread ID identifies the conversation. It does not fetch messages or grant access. Our application loads the snapshot through an owner-scoped route, validates the response, and replaces the actual SDK history before enabling Send.

Each generation gets a fresh run ID. The follow-up uses the same server thread, with the restored user and assistant text in its request. Message IDs are local SDK metadata; this text snapshot does not preserve them.

Loading ends on an assistant message, so it does not ask the SDK to generate another reply. An empty saved thread also loads without generation. A failed load preserves the current conversation and leaves Send unavailable for an unloaded selection.

## Save against the version you loaded

The save request contains two application values:

<hb-code-example header="Versioned save request">

```ts
const body = {
  expectedVersion: loaded.version,
  messages: completedText,
};
```

</hb-code-example>

The repository checks the owner, thread ID, and version in one atomic update. A successful save returns the next version and its saved messages. Keep that returned snapshot only after validating it.

If another client saves first, the version no longer matches. A 409 is useful information: our browser has an older view. Keep the unsaved text, explain what happened, and let the user decide when to reload. Retrying the same write automatically would hide that decision.

The workbench's competing-client action makes an ordinary independent PUT using the last server snapshot. It advances the server version while leaving this browser's loaded version unchanged. The resulting conflict comes from the actual version check.

## Save completed text deliberately

Save is enabled only after a fresh, successful generation. Being idle is not enough: an error, cancellation, interrupted run, or output limit must not turn partial text into a completed conversation.

The shared codec accepts at most 40 plain user/assistant messages, 2,000 characters per message, and a 64,000-byte serialized document. It rejects unsupported or oversized content rather than truncating it. Browser and server validate this contract independently.

Loading invalidates the previous generation's save eligibility. Complete another successful reply before saving again. There is no autosave in this example.

## Implementation

- [Angular client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/angular/src/app/server-workbench.ts) binds the real SDK to explicit application controls.
- [Text codec](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-history.ts) validates the narrow saved-text format.
- [Shared server controller](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-server-history.ts) guards requests, versions, replacement, and stale responses.
- [Demo server composition](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/workbench-threads.ts) supplies the local session and isolated records.
- [Application endpoint](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/thread-app.ts) checks identity, Origin, input, ownership, and admission before streaming.
- [Thread repository](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/server/thread-store.ts) defines the owner-scoped atomic storage contract.

For deployment, supply your application's verified identity, durable repository, and shared admission policy. Continue with [Securing a Public Endpoint](/docs/angular/recipes/public-endpoint).

For a runnable TypeScript/Postgres reference that survives a server restart, see [Durable recovery with b4.run](/docs/angular/platform/b4run). It separates conversation checkpoints, native approval grants, and the application’s accepted plan.
