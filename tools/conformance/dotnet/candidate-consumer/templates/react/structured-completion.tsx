import { useState } from 'react';
import { useStructuredCompletion } from '@hashbrownai/react';
import {
  candidateAnswerSchema,
  type CandidateConfiguration,
  candidateSystem,
} from '../candidate-runtime';
import { CandidatePanel, useCandidateEnvironment } from './panel';

/** Direct mounted consumer of the actual public useStructuredCompletion facade. */
export function StructuredCompletionLeaf({
  config,
}: {
  config: CandidateConfiguration;
}) {
  const environment = useCandidateEnvironment(config);
  const [input, setInput] = useState<string | undefined>(undefined);
  const result = useStructuredCompletion({
    system: candidateSystem,
    tools: environment.tools,
    transport: environment.runtime.transport,
    threadId: config.threadId,
    input,
    schema: candidateAnswerSchema,
    debounceTime: 0,
  });
  return (
    <CandidatePanel
      config={config}
      pending={result.pendingConversationRecovery}
      recovery={result.recovery}
      data={{
        output: result.result ?? null,
        state: result.state,
        isLoading: result.isLoading,
        isResuming: result.isResuming,
        pendingInterrupts: result.pendingInterrupts,
        error: result.error
          ? { name: result.error.name, message: result.error.message }
          : null,
        ...environment.runtime.observations(),
      }}
      actions={{
        start: (prompt) => setInput(prompt),
        next: (prompt) => setInput(prompt),
        stop: () => result.stop(),
        configuration: () => result.getRecoveryConfiguration(),
        restore: (snapshot, options) =>
          result.restoreConversation(snapshot, options),
        settle: (options) => result.resumeConversationRecovery(options),
        restored: () => setInput(config.prompt),
        negatives: {
          'negative-resume': () =>
            result.resume({
              batchId: result.pendingInterrupts?.id ?? '',
              entries: [],
            }),
          'negative-generate': () => result.reload(),
          'negative-set-state': () => result.setState({ candidate: true }),
        },
      }}
    >
      <pre data-testid="output">{JSON.stringify(result.result ?? null)}</pre>
    </CandidatePanel>
  );
}
