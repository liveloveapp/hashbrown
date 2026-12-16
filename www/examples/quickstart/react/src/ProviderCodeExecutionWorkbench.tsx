import { createPortal } from 'react-dom';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import {
  providerCodeExecutionBatches,
  providerCodeExecutionResult,
} from '../../runtime/workbench-provider-code-execution';
import { ProviderCodeExecutionResultView } from './ProviderCodeExecutionResultView';
import { useEvidenceChat } from './useEvidenceChat';

const lesson = {
  kind: 'provider-code-execution',
  batches: providerCodeExecutionBatches,
  project: providerCodeExecutionResult,
} as const;

/** Render the live SDK projection or a historical frame in this React conversation. */
export function ProviderCodeExecutionWorkbenchConversation({
  active,
  navigation,
}: {
  readonly active: boolean;
  readonly navigation: WorkbenchNavigation;
}) {
  const { host, live, frame } = useEvidenceChat(lesson, active, navigation);
  const result = frame?.release;
  return (
    <>
      <div ref={host} />
      {live &&
        createPortal(
          <div className="wb-recorded-result">
            {result?.kind === lesson.kind && (
              <ProviderCodeExecutionResultView result={result} />
            )}
            {frame?.status === 'error' && (
              <p role="alert">The scripted request failed.</p>
            )}
            {frame?.status === 'cancelled' && <p role="status">Run stopped.</p>}
          </div>,
          live,
        )}
    </>
  );
}
