import { OrderRows } from './OrderRows';
import { useChat } from '@hashbrownai/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createReleaseWorkbenchTransport,
  observeRelease,
  releaseDisplayResult,
} from '../../runtime/workbench-release';
import { workbenchScriptedPrompt } from '../../runtime/workbench-lesson-prompts';
import { getWorkbenchLesson } from '../../runtime/workbench-lessons';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Uses the React chat SDK to observe scripted AG-UI events and real HTTP retry behavior. */
export function ReleaseWorkbenchConversation({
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
  const [transport] = useState(() =>
    createReleaseWorkbenchTransport(
      store,
      getWorkbenchLesson(window.location.search).id,
    ),
  );
  const chat = useChat({
    system:
      transport.kind === 'tool-grouping'
        ? 'Check the order history.'
        : 'Demonstrate the returns policy.',
    debounceTime: 0,
    transport,
  });
  const previousError = useRef<unknown>(undefined);
  useLayoutEffect(() => {
    const stop = () => stopWorkbench(store, chat);
    commands.current = {
      send: () => {
        previousError.current = chat.error;
        chat.sendMessage(store.send(workbenchScriptedPrompt(transport.kind)));
      },
      stop,
      reset: () => {
        stop();
        chat.setMessages([]);
      },
    };
  });
  useEffect(() => {
    if (chat.error) {
      if (chat.error !== previousError.current) store.settle('error');
      return;
    }
    observeRelease(
      store,
      transport,
      chat.messages,
      chat.subagents,
      chat.isLoading,
      chat.lastRunFinishReason,
    );
  }, [
    store,
    transport,
    chat.messages,
    chat.subagents,
    chat.isLoading,
    chat.lastRunFinishReason,
    chat.error,
  ]);

  const frame = snapshot.frame;
  const result = releaseDisplayResult(frame);
  return (
    <>
      <div ref={host} />
      {live &&
        createPortal(
          <div className="wb-recorded-result">
            {result?.kind === 'tool-grouping' && (
              <OrderRows rows={result.rows} />
            )}
            {result?.kind === 'subagents' &&
              result.runs.map((run) => (
                <article key={run.subagentRunId} data-status={run.status}>
                  <strong>
                    {run.name} · {run.status}
                  </strong>
                  {run.reply && <p>{run.reply}</p>}
                </article>
              ))}
            {result?.kind === 'http-retries' && (
              <>
                <dl>
                  {result.statuses.map((status, i) => (
                    <div key={i} data-status={status}>
                      <dt>Attempt {i + 1}</dt>
                      <dd>HTTP {status}</dd>
                    </div>
                  ))}
                </dl>
                {result.reply && <p>{result.reply}</p>}
              </>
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
