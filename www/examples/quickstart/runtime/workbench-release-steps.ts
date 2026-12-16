import { isRecord } from './workbench-capture';
import type { ReleaseDemoKind } from './workbench-release-result';
import type { TurnEvidence } from './workbench-result-steps';

/** Map scripted transport observations and actual SDK snapshots to the same turn. */
export function releaseSteps(
  lesson: ReleaseDemoKind,
  { frames, add, framework }: TurnEvidence,
) {
  // React can expose the two start events separately. Seek to the first
  // concurrent snapshot when available, keeping partial runs inspectable.
  const concurrent =
    lesson === 'subagents' &&
    frames.find(
      ({ frame }) =>
        frame.kind === 'parsed' &&
        frame.release?.kind === 'subagents' &&
        frame.release.runs.length > 1 &&
        frame.release.runs.every((run) => run.status === 'running'),
    );
  const seen = new Map<string, string>();
  let attempts = 0;
  for (const item of frames) {
    const { kind, payload, release, status } = item.frame;
    if (kind === 'request' && isRecord(payload)) {
      const input = isRecord(payload.input) ? payload.input : {};
      const request = {
        runId: input.runId,
        attempt: payload.attempt,
        messages: input.messages,
      };
      if (lesson === 'http-retries' && payload.attempt === 2) {
        add(
          item,
          'policy',
          'Hashbrown',
          'Retries the same request',
          'HttpTransport waits 500 ms, then retries with the same run ID.',
          undefined,
          { label: 'Retry attempt', data: request },
        );
      } else {
        add(
          item,
          'request',
          'Hashbrown',
          'Starts a chat run',
          lesson === 'subagents'
            ? 'The scripted stream sends a SUBAGENT_STARTED event for each invocation.'
            : 'HttpTransport sends the request to a simulated endpoint in the browser.',
          undefined,
          { label: 'Chat request', data: request },
        );
      }
    }
    if (!release || release.kind !== lesson) continue;
    if (kind === 'complete' && status === 'complete') {
      if (release.kind === 'subagents' && release.runs.length) {
        add(
          item,
          'render',
          'Renderer',
          'Groups replies by run',
          framework +
            ' renders each reply under its author using the subagent run ID.',
          undefined,
          { label: 'Subagent runs', data: release.runs },
        );
      } else if (release.kind === 'http-retries' && release.reply) {
        add(
          item,
          'render',
          'Renderer',
          'Displays one reply',
          framework +
            ' renders the reply from the accepted stream in the original turn.',
          undefined,
          { label: 'Assistant reply', data: release.reply },
        );
      }
      continue;
    }
    if (kind !== 'parsed') continue;
    if (release.kind === 'http-retries') {
      const status = release.statuses.at(-1);
      if (!status || release.statuses.length <= attempts) continue;
      attempts = release.statuses.length;
      const detail = {
        label: 'HTTP response',
        data: { attempt: attempts, status },
      };
      if (status === 429)
        add(
          item,
          'response',
          'Browser',
          'Returns HTTP 429',
          'The endpoint rejects the request before it starts streaming. This status matches the retry policy.',
          undefined,
          detail,
        );
      else if (status === 200)
        add(
          item,
          'ready',
          'Browser',
          'Accepts the request',
          'HTTP 200 opens the stream. The run still needs a terminal event before it can finish.',
          undefined,
          detail,
        );
      continue;
    }
    const changed = release.runs.filter(
      (run) => seen.get(run.subagentRunId) !== run.status,
    );
    if (!changed.length) continue;
    for (const run of changed) seen.set(run.subagentRunId, run.status);
    const completed = changed.find((run) => run.status === 'complete');
    if (!completed) {
      if (concurrent && item.index < concurrent.index) continue;
      add(
        item,
        'progress',
        'Hashbrown',
        'Tracks active subagents',
        (framework.toLowerCase() === 'react'
          ? 'chat.subagents'
          : 'chat.subagents()') +
          ' tracks each invocation by ID, even when names repeat.',
        undefined,
        { label: 'Active runs', data: release.runs },
      );
    } else {
      const pending = release.runs.find((run) => run.status === 'running');
      add(
        item,
        pending ? 'handler' : 'ready',
        'Hashbrown',
        completed.name + ' finishes',
        pending
          ? 'The reply carries its author’s subagentRunId. ' +
              pending.name +
              ' is still running.'
          : 'SUBAGENT_FINISHED closes this invocation. The parent chat has its own lifecycle.',
        undefined,
        { label: 'Completed run', data: completed },
      );
    }
  }
}
