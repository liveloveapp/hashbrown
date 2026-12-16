/** The browser-only scenarios use actual SDK events and scripted server responses. */
export type ReleaseDemoKind = 'tool-grouping' | 'subagents' | 'http-retries';

/** Public display fields retained for each row, including the original call IDs. */
export interface OrderRow {
  readonly label: string;
  readonly calls: readonly {
    readonly toolCallId: string;
    readonly label: string;
  }[];
  readonly error?: string;
}

/** The limited fields displayed by the SDK clients and read-only player. */
export type WorkbenchReleaseResult =
  | { readonly kind: 'tool-grouping'; readonly rows: readonly OrderRow[] }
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
  if (value.kind === 'tool-grouping') {
    if (
      !('rows' in value) ||
      !Array.isArray(value.rows) ||
      !value.rows.length ||
      value.rows.length > 3
    )
      return false;
    const ids = new Set<string>();
    return value.rows.every(
      (row) =>
        row &&
        typeof row.label === 'string' &&
        row.label.trim() &&
        Array.isArray(row.calls) &&
        row.calls.length > 0 &&
        row.calls.length <= 3 &&
        (row.error === undefined ||
          (typeof row.error === 'string' && row.calls.length === 1)) &&
        row.calls.every((call: OrderRow['calls'][number]) => {
          if (
            !call ||
            typeof call.label !== 'string' ||
            typeof call.toolCallId !== 'string' ||
            !call.toolCallId ||
            ids.has(call.toolCallId)
          )
            return false;
          ids.add(call.toolCallId);
          return ids.size <= 3;
        }),
    );
  }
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
