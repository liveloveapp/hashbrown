import type { File, Points, Section } from './workbench-source-excerpts';

/** Highlight the display-only path from a provider call through logs and file metadata. */
export function providerCodeExecutionExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const chat = file(
    react ? 'react/src/useEvidenceChat.ts' : 'angular/src/app/evidence-chat.ts',
  );
  const logic = file('runtime/workbench-provider-code-execution.ts');
  const view = file(
    react
      ? 'react/src/ProviderCodeExecutionResultView.tsx'
      : 'angular/src/app/provider-code-execution-result-view.ts',
  );
  return {
    prompt: sdk(
      'Use the provider projection',
      "kind: 'provider-code-execution'",
      'project: providerCodeExecutionResult',
    ),
    request: chat(
      'Start the chat turn',
      'const prompt = workbenchScriptedPrompt',
      'store.send(prompt)',
      'store.send(prompt)',
    ),
    call: logic(
      'Identify provider calls',
      'const call = turn.assistants',
      'if (!call) return;',
      'answer.serverToolCalls',
      "call.builtin === 'code_execution'",
    ),
    execute: logic(
      'Read the code argument',
      'const call = turn.assistants',
      'const result = readOutput',
      'const code =',
      '? call.args.code',
    ),
    response: logic(
      'Read provider logs',
      'const item: unknown = JSON.parse',
      'return { output: logs.logs',
      'const logs: unknown',
      'return { output: logs.logs',
    ),
    citation: logic(
      'Match citation and container IDs',
      'const result = readOutput',
      'containerId: file.containerId',
      'const citations = turn.assistants',
      'citations.some',
    ),
    render: view(
      'Display file metadata',
      react ? '{file && (' : '@if (result().file',
      '</footer>',
      'file.title',
      'file.fileId',
    ),
    cancel: chat(
      'Stop the active chat',
      react ? 'const stop = ()' : 'stopWorkbench(session.store',
    ),
    error: chat('Handle a failed run', "settle('error')"),
  };
}
