import { useChat } from '@hashbrownai/react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type ConversationRecoveryResult,
  isConversationRecoveryResult,
  recoveryHeading,
} from '../../runtime/workbench-conversation-recovery';
import { createConversationRecoverySession } from '../../runtime/workbench-conversation-recovery-session';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Render only the receipt and execution evidence recorded for this recovery. */
export function ConversationRecoveryView({
  result,
}: {
  readonly result: ConversationRecoveryResult;
}) {
  const confirmed = result.phase === 'complete' && result.labelId;
  return (
    <article
      data-recovery={result.phase}
      data-status={confirmed ? 'complete' : 'pending'}
    >
      <strong>{recoveryHeading(result)}</strong>
      <dl>
        <div>
          <dt>Return</dt>
          <dd>Order #1041</dd>
        </div>
        <div>
          <dt>Label</dt>
          <dd>
            {result.labelId ??
              (result.outcome === 'pending' ? 'Pending' : 'Unknown')}
          </dd>
        </div>
        <div>
          <dt>Browser tool calls</dt>
          <dd>{result.toolExecutions}</dd>
        </div>
      </dl>
    </article>
  );
}

/** Restore an inert browser call through useChat and submit a single explicit recovery outcome. */
export function ConversationRecoveryWorkbenchConversation({
  active,
  navigation,
}: {
  readonly active: boolean;
  readonly navigation: WorkbenchNavigation;
}) {
  const { store, snapshot, host, live, commands } = useRecipeWorkbench(
    'scripted',
    active,
    navigation,
  );
  const [lesson] = useState(() => createConversationRecoverySession(store));
  const [unavailable, setUnavailable] = useState(false);
  const chat = useChat({ ...lesson.configuration, debounceTime: 0 });

  useLayoutEffect(() => {
    const stop = () => {
      lesson.stop();
      stopWorkbench(store, chat);
    };
    commands.current = {
      send: () => {
        const expectedRevision = chat.recovery.revision;
        lesson.restore(unavailable, (snapshot) => {
          chat.restoreConversation(snapshot, { expectedRevision });
        });
      },
      stop,
      reset: stop,
    };
  });
  useEffect(() => {
    lesson.observe({
      pending: chat.pendingConversationRecovery,
      resume: (options) => chat.resumeConversationRecovery(options),
      busy: chat.isLoading || chat.isResuming,
      finishReason: chat.lastRunFinishReason,
      error: chat.error,
    });
  }, [lesson, chat]);

  const frame = snapshot.frame;
  return (
    <>
      <div ref={host} />
      {live &&
        createPortal(
          <div className="wb-recorded-result">
            {frame?.status === 'error' ? (
              <p role="alert">Recovery failed. The label status is unknown.</p>
            ) : frame?.status === 'cancelled' ? (
              <p role="status">Run stopped.</p>
            ) : (
              isConversationRecoveryResult(frame?.release) && (
                <ConversationRecoveryView result={frame.release} />
              )
            )}
            {snapshot.cursor === null && snapshot.status !== 'loading' && (
              <label>
                Carrier lookup{' '}
                <select
                  value={unavailable ? 'unavailable' : 'found'}
                  onChange={(event) =>
                    setUnavailable(event.target.value === 'unavailable')
                  }
                >
                  <option value="found">Label found</option>
                  <option value="unavailable">Record unavailable</option>
                </select>
              </label>
            )}
          </div>,
          live,
        )}
    </>
  );
}
