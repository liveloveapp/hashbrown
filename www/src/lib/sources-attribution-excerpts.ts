import type { File, Points, Section } from './workbench-source-excerpts';

/** Highlight SDK submission, grouping, source collection and attribution ownership. */
export function sourcesAttributionExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const chat = file(
    react ? 'react/src/useEvidenceChat.ts' : 'angular/src/app/evidence-chat.ts',
  );
  const logic = file('runtime/workbench-sources-attribution.ts');
  const view = file(
    react
      ? 'react/src/SourcesAttributionResultView.tsx'
      : 'angular/src/app/sources-attribution-result-view.ts',
  );
  return {
    prompt: sdk(
      'Use the source projection',
      "kind: 'sources-attribution'",
      'project: sourcesAttributionResult',
    ),
    request: chat(
      'Start the chat turn',
      'const prompt = workbenchScriptedPrompt',
      'store.send(prompt)',
      'store.send(prompt)',
    ),
    state: logic(
      'Group the current turn',
      'const turn = groupTurns',
      'if (!answers.length)',
      'const turn = groupTurns',
    ),
    response: logic(
      'Repeat a source ID across answers',
      "runId + '-policy'",
      'attribution: [returns, shipping]',
      'sources: [policy, carrier]',
      'attribution: [returns, shipping]',
    ),
    citation: logic(
      'Collect sources and attribution records',
      'const turn = groupTurns',
      "return { kind: 'sources-attribution'",
      'const sources = collectTurnSources',
      'const attributions = collectTurnAttributions',
    ),
    render: view(
      'Keep each record with its answer',
      react ? 'answers.map(' : '@for (answer of',
      '</article>',
      'assistantMessageId === answer.id',
      'attribution.html',
    ),
    cancel: chat(
      'Stop the active chat',
      react ? 'const stop = ()' : 'stopWorkbench(session.store',
    ),
    error: chat('Handle a failed run', "settle('error')"),
  };
}
