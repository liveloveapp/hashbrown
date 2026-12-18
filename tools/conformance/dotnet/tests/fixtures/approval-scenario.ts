import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DotnetFixture, runInput } from '../../harness/http-fixture';

/** Request identity for the protected approval scenarios. */
export const alice = { 'X-Fixture-Principal': 'alice' };
/** Enable native approvals on durable sessions. */
export const environment = {
  FixtureNativeSessions: 'true',
  FixtureNativeApprovals: 'true',
  Workflow: '',
};
/** User request matched by the protected airport script. */
export const prompt = 'Protected native airport';
const evidenceRun = crypto.randomUUID();

/** Registers strict generic tool-call/output HTTP responses; the native framework creates approval objects. */
export function script(fixture: DotnetFixture) {
  fixture.mock.onToolResult('protected-airport', {
    content: 'Protected complete',
  });
  fixture.mock.onMessage(prompt, {
    toolCalls: [
      {
        id: 'protected-airport',
        name: 'lookupAirport',
        arguments: { code: 'PDX' },
      },
    ],
  });
}

/** Reads bounded fixture metadata and actual effect rows independently of journal authority. */
export async function state(
  fixture: DotnetFixture,
  threadId = 'fixture-thread',
) {
  const response = await fetch(
    `${fixture.url}/__test/native-approval-state?threadId=${threadId}`,
    { headers: alice },
  );
  expect(response.status).toBe(200);
  const observed = await response.json();
  record({ worker: fixture.url, requests: fixture.requests, observed });
  return observed;
}

/** Reads only safe derived lease/session facts from the existing authenticated physical observation. */
export async function abortSavedState(
  fixture: DotnetFixture,
  threadId: string,
) {
  const response = await fetch(
    `${fixture.url}/__test/native-recovery-state?threadId=${encodeURIComponent(threadId)}`,
    { headers: alice },
  );
  expect(response.status).toBe(200);
  const observed = await response.json();
  const row = observed.session;
  const session = {
    id: row.id,
    state: row.state,
    generation: row.generation,
    revision: row.revision,
    tokenPresent: typeof row.token === 'string' && row.token.length > 0,
    tokenNull: row.token === null,
    leasePresent:
      typeof row.lease_until === 'string' && row.lease_until.length > 0,
    leaseNull: row.lease_until === null,
    admittedRequestNull: row.admitted_request === null,
  };
  record({ worker: fixture.url, abortSavedSession: session });
  return { session };
}

/** Derives exact decisions from genuine public interrupts and validates an event accumulator against saved public history. */
export async function decisionInput(
  fixture: DotnetFixture,
  input: Omit<ReturnType<typeof runInput>, 'tools'> & { tools: object[] },
  events: ReadonlyArray<Record<string, unknown>>,
  decision: 'approve' | 'decline' | 'cancel',
) {
  const response = await fetch(
    `${fixture.url}/threads/${input.threadId}/native-session`,
    {
      method: 'POST',
      headers: { ...alice, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tools: input.tools,
        forwardedProps: input.forwardedProps,
      }),
    },
  );
  expect(response.status).toBe(200);
  const recovered = await response.json();
  expect(recovered.disposition).toBe('Pending');
  const terminal = events.at(-1) as {
    outcome: { interrupts: Array<{ id: string }> };
  };
  expect(recovered.snapshot.interrupts).toEqual(terminal.outcome.interrupts);
  const starts = events.filter((event) => event.type === 'TOOL_CALL_START');
  const parents = [
    ...new Set(
      starts.map(
        (event) => event.parentMessageId ?? `assistant-${event.toolCallId}`,
      ),
    ),
  ];
  const messages = [
    ...input.messages,
    ...parents.map((parent) => ({
      id: parent,
      role: 'assistant',
      content: '',
      toolCalls: starts
        .filter(
          (event) =>
            (event.parentMessageId ?? `assistant-${event.toolCallId}`) ===
            parent,
        )
        .map((event) => ({
          id: event.toolCallId,
          type: 'function',
          function: {
            name: event.toolCallName,
            arguments: events
              .filter(
                (item) =>
                  item.type === 'TOOL_CALL_ARGS' &&
                  item.toolCallId === event.toolCallId,
              )
              .map((item) => item.delta)
              .join(''),
          },
        })),
    })),
  ];
  expect(messages).toEqual(recovered.snapshot.messages);
  record({
    publicEvents: events,
    publicSnapshot: recovered.snapshot,
    accumulatedMessages: messages,
  });
  const validatedMessages: typeof recovered.snapshot.messages = messages;
  return {
    ...input,
    runId: crypto.randomUUID(),
    messages: validatedMessages,
    resume: terminal.outcome.interrupts.map((interrupt) =>
      decision === 'cancel'
        ? { interruptId: interrupt.id, status: 'cancelled' }
        : {
            interruptId: interrupt.id,
            status: 'resolved',
            payload: { approved: decision === 'approve' },
          },
    ),
  };
}

/** Waits for the fixture to observe the exact journal boundary. */
export async function stage(fixture: DotnetFixture, expected: string) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const value = await (
      await fetch(`${fixture.url}/__test/native-stage`)
    ).json();
    if (value.stage === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Missing ${expected}: ${fixture.diagnostics()}`);
}

/** Collects bounded genuine SSE bytes while allowing a withheld terminal or transport abort. */
export function observeRun(fixture: DotnetFixture, input: unknown) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  let body = '';
  const done = (async () => {
    try {
      const response = await fetch(`${fixture.url}/run`, {
        method: 'POST',
        headers: { ...alice, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      const decoder = new TextDecoder();
      for await (const bytes of response.body ?? []) {
        body += decoder.decode(bytes, { stream: true });
        if (body.length > 262144)
          throw new Error('Unbounded native fixture response');
      }
      body += decoder.decode();
      return response.status;
    } catch {
      return 0;
    } finally {
      clearTimeout(timeout);
      record({
        worker: fixture.url,
        requests: fixture.requests,
        observedPublicBody: body,
      });
    }
  })();
  return { body: () => body, done, cancel: () => controller.abort() };
}

/** Persists bounded qualification observations only when an owned evidence directory is explicitly configured. */
export function record(value: unknown) {
  const directory = process.env['DOTNET_NATIVE_APPROVAL_EVIDENCE_DIRECTORY'];
  if (!directory) return;
  const encoded = JSON.stringify({
    runId: evidenceRun,
    test: expect.getState().currentTestName,
    evidence: value,
  });
  if (encoded.length > 1048576)
    throw new Error('Native approval evidence exceeds its bound');
  mkdirSync(directory, { recursive: true });
  appendFileSync(join(directory, 'observations.jsonl'), encoded + '\n');
}

/** Reads the real scoped operator inspection. */
export async function inspect(fixture: DotnetFixture) {
  const response = await fetch(
    `${fixture.url}/native-sessions/alice/fixture-thread`,
    { headers: { 'X-Fixture-Principal': 'operator' } },
  );
  expect(response.status).toBe(200);
  return response.json();
}

/** Sends expected-state/generation/revision CAS to the real scoped operator endpoint. */
export async function operate(
  fixture: DotnetFixture,
  status: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return fetch(`${fixture.url}/native-sessions/alice/fixture-thread/retire`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Fixture-Principal': 'operator',
    },
    body: JSON.stringify({
      expectedState: status.state,
      expectedGeneration: status.generation,
      expectedRevision: status.revision,
      externalQuiescenceAcknowledged: true,
      outcome: 'Retired',
      reason: 'Fixture worker was killed and its exit awaited',
      evidenceReference: 'fixture://observed-process-exit',
      ...extra,
    }),
  });
}
