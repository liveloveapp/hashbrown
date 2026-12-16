/** The browser-only scenarios use actual SDK events and scripted server responses. */
export type ReleaseDemoKind = 'subagents' | 'http-retries';

/** The limited fields displayed by the SDK clients and read-only player. */
export type WorkbenchReleaseResult =
  | {
      readonly kind: 'subagents';
      readonly runs: readonly {
        readonly subagentRunId: string;
        readonly name: string;
        readonly status: 'running' | 'complete';
        readonly reply: string;
      }[];
    }
  | {
      readonly kind: 'http-retries';
      readonly statuses: readonly number[];
      readonly reply: string;
    };

/** Validates captured display data before either framework renders untrusted JSON. */
export function isWorkbenchReleaseResult(
  value: unknown,
): value is WorkbenchReleaseResult {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false;
  if (value.kind === 'http-retries') {
    return (
      'reply' in value &&
      typeof value.reply === 'string' &&
      'statuses' in value &&
      Array.isArray(value.statuses) &&
      (value.statuses.length === 1 || value.statuses.length === 2) &&
      value.statuses[0] === 429 &&
      (value.statuses.length === 1 ? !value.reply : value.statuses[1] === 200)
    );
  }
  return (
    value.kind === 'subagents' &&
    'runs' in value &&
    Array.isArray(value.runs) &&
    value.runs.length > 0 &&
    value.runs.length <= 2 &&
    value.runs.every(
      (run) =>
        !!run &&
        typeof run === 'object' &&
        typeof run.subagentRunId === 'string' &&
        run.subagentRunId.trim().length > 0 &&
        typeof run.name === 'string' &&
        run.name.trim().length > 0 &&
        typeof run.reply === 'string' &&
        (run.status === 'running' || run.status === 'complete'),
    ) &&
    new Set(value.runs.map((run) => run.subagentRunId)).size ===
      value.runs.length
  );
}
