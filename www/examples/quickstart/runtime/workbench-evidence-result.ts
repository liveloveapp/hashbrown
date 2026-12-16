import type { Chat, TurnAttribution } from '@hashbrownai/core';

/** The current turn's answers, unique source list and original attribution owners. */
export interface SourcesAttributionResult {
  readonly kind: 'sources-attribution';
  readonly answers: readonly { readonly id: string; readonly text: string }[];
  readonly sources: readonly Readonly<Chat.ServerToolCallSource>[];
  readonly attributions: readonly TurnAttribution[];
}

/** A provider's display-only call projection. No file contents or executable links. */
export interface ProviderCodeExecutionResult {
  readonly kind: 'provider-code-execution';
  readonly callId: string;
  readonly code: string;
  readonly output?: string;
  readonly file?: {
    readonly title: string;
    readonly fileId: string;
    readonly containerId: string;
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Verify the order demo's snapshots before either renderer uses the captured values. */
export function isSourcesAttributionResult(
  value: unknown,
): value is SourcesAttributionResult {
  if (!record(value) || value.kind !== 'sources-attribution') return false;
  const { answers, sources, attributions } = value;
  if (
    !Array.isArray(answers) ||
    !answers.length ||
    answers.length > 2 ||
    !Array.isArray(sources) ||
    sources.length > 2 ||
    !Array.isArray(attributions) ||
    attributions.length > 3
  )
    return false;
  const ids = new Set<string>();
  const sourceIds = new Set<string>();
  return (
    answers.every((answer) => {
      if (
        !record(answer) ||
        !text(answer.id) ||
        ids.has(answer.id) ||
        !text(answer.text)
      )
        return false;
      ids.add(answer.id);
      return true;
    }) &&
    sources.every((source) => {
      if (
        !record(source) ||
        !text(source.id) ||
        sourceIds.has(source.id) ||
        !text(source.title) ||
        source.kind !== 'document'
      )
        return false;
      sourceIds.add(source.id);
      return true;
    }) &&
    attributions.every((entry) => {
      if (
        !record(entry) ||
        !text(entry.assistantMessageId) ||
        !ids.has(entry.assistantMessageId)
      )
        return false;
      const item = entry.attribution;
      return (
        record(item) &&
        item.provider === 'google' &&
        item.kind === 'search-suggestions' &&
        item.mustRender === true &&
        text(item.html)
      );
    })
  );
}

/** Accept only plain display data from a captured provider execution. */
export function isProviderCodeExecutionResult(
  value: unknown,
): value is ProviderCodeExecutionResult {
  if (
    !record(value) ||
    value.kind !== 'provider-code-execution' ||
    !text(value.callId) ||
    typeof value.code !== 'string'
  )
    return false;
  const { output, file } = value;
  if (output !== undefined && !text(output)) return false;
  return (
    file === undefined ||
    (text(output) &&
      record(file) &&
      text(file.title) &&
      text(file.fileId) &&
      text(file.containerId))
  );
}
