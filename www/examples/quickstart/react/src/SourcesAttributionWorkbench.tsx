import { createPortal } from 'react-dom';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import {
  sourcesAttributionBatches,
  sourcesAttributionResult,
} from '../../runtime/workbench-sources-attribution';
import { SourcesAttributionResultView } from './SourcesAttributionResultView';
import { useEvidenceChat } from './useEvidenceChat';

const lesson = {
  kind: 'sources-attribution',
  batches: sourcesAttributionBatches,
  project: sourcesAttributionResult,
} as const;

/** Render the live SDK projection or a historical frame in this React conversation. */
export function SourcesAttributionWorkbenchConversation({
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
              <SourcesAttributionResultView result={result} />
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
