import {
  type CustomSchemaResult,
  type ExposeMarkdownResult,
  isCustomSchemaResult,
  isExposeMarkdownResult,
  isSchemaInteropResult,
  type SchemaInteropResult,
} from './workbench-local-script-results';
import {
  type ConversationRecoveryResult,
  isConversationRecoveryResult,
} from './workbench-conversation-recovery';
import {
  isProviderCodeExecutionResult,
  isSourcesAttributionResult,
  type ProviderCodeExecutionResult,
  type SourcesAttributionResult,
} from './workbench-evidence-result';

/** The browser-only scenarios use actual SDK events and scripted server responses. */
export type ReleaseDemoKind = 'tool-grouping' | 'subagents' | 'http-retries';

/** Keep the invocation suffix visible while the full ID remains available for inspection. */
export function subagentLabel(run: {
  readonly name: string;
  readonly subagentRunId: string;
}) {
  const id = run.subagentRunId;
  return run.name + ' ' + id.slice(Math.max(0, id.lastIndexOf('/')));
}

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
  | CustomSchemaResult
  | SchemaInteropResult
  | ConversationRecoveryResult
  | ExposeMarkdownResult
  | SourcesAttributionResult
  | ProviderCodeExecutionResult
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
      readonly retryAfter?: 1 | 6;
      readonly reply: string;
    };

/** Validates captured display data before either framework renders untrusted JSON. */
export function isWorkbenchReleaseResult(
  value: unknown,
): value is WorkbenchReleaseResult {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false;
  if (value.kind === 'custom-schema') return isCustomSchemaResult(value);
  if (value.kind === 'schema-interop') return isSchemaInteropResult(value);
  if (value.kind === 'conversation-recovery')
    return isConversationRecoveryResult(value);
  if (value.kind === 'expose-markdown') return isExposeMarkdownResult(value);
  if (value.kind === 'sources-attribution')
    return isSourcesAttributionResult(value);
  if (value.kind === 'provider-code-execution')
    return isProviderCodeExecutionResult(value);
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
      (!('retryAfter' in value) ||
        value.retryAfter === 1 ||
        (value.retryAfter === 6 && value.statuses.length === 1)) &&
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
