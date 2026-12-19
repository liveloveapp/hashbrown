import { subagentLabel } from '../../runtime/workbench-release-result';
import { CustomSchemaView } from './CustomSchemaWorkbench';
import { SchemaInteropView } from './SchemaInteropWorkbench';
import { ConversationRecoveryView } from './ConversationRecoveryWorkbench';
import { ExposeMarkdownView } from './ExposeMarkdownWorkbench';
import { SourcesAttributionResultView } from './SourcesAttributionResultView';
import { ProviderCodeExecutionResultView } from './ProviderCodeExecutionResultView';
import { OrderRows } from './OrderRows';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { createWorkbenchStore } from '../../runtime/workbench';
import { getWorkbenchLesson } from '../../runtime/workbench-lessons';
import { recordedResult } from '../../runtime/workbench-recorded';
import {
  mountWorkbench,
  type WorkbenchNavigation,
} from '../../runtime/workbench-view';
import { PlanCard } from './WorkbenchPlanCard';

/** Playback uses a separate store and cannot instantiate a live session. */
export function RecordedWorkbench({
  active,
  navigation,
}: {
  active: boolean;
  navigation: WorkbenchNavigation;
}) {
  const lesson = getWorkbenchLesson(window.location.search);
  const [store] = useState(() => createWorkbenchStore(lesson.format));
  const host = useRef<HTMLDivElement>(null);
  const [shell, setShell] = useState<ReturnType<typeof mountWorkbench> | null>(
    null,
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const result = recordedResult(lesson.id, snapshot.frame);
  useLayoutEffect(() => {
    if (!host.current) return;
    const view = mountWorkbench(host.current, store, {
      framework: 'React',
      managedChat: true,
      lesson,
      send: () => undefined,
      stop: () => undefined,
      reset: () => undefined,
    });
    setShell(view);
    return () => view.dispose();
  }, [lesson, store]);
  useLayoutEffect(() => {
    shell?.navigation(navigation);
    if (!active) shell?.pause();
  }, [shell, navigation, active]);
  return (
    <>
      <div ref={host} />
      {shell &&
        result &&
        createPortal(
          <div className="wb-recorded-result">
            {result.scenario?.kind === 'custom-schema' && (
              <CustomSchemaView result={result.scenario} />
            )}
            {result.scenario?.kind === 'schema-interop' && (
              <SchemaInteropView result={result.scenario} />
            )}
            {result.scenario?.kind === 'conversation-recovery' && (
              <ConversationRecoveryView result={result.scenario} />
            )}
            {result.scenario?.kind === 'expose-markdown' && (
              <ExposeMarkdownView result={result.scenario} />
            )}
            {result.scenario?.kind === 'sources-attribution' && (
              <SourcesAttributionResultView result={result.scenario} />
            )}
            {result.scenario?.kind === 'provider-code-execution' && (
              <ProviderCodeExecutionResultView result={result.scenario} />
            )}
            {result.facts.length > 0 && (
              <dl>
                {result.facts.map(({ label, value, status }) => (
                  <div key={label} data-status={status}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {result.rows && <OrderRows rows={result.rows} />}
            {result.runs?.map((run) => (
              <article key={run.subagentRunId} data-status={run.status}>
                <strong title={run.subagentRunId}>
                  {subagentLabel(run)} · {run.status}
                </strong>
                {run.reply && <p>{run.reply}</p>}
              </article>
            ))}
            {result.plan && <PlanCard {...result.plan} />}
            {result.text && <p>{result.text}</p>}
            {result.code && <pre>{result.code}</pre>}
            {result.suggestions?.map(({ title, reason }) => (
              <article key={title}>
                <strong>{title}</strong>
                <p>{reason}</p>
              </article>
            ))}
          </div>,
          shell.live,
        )}
    </>
  );
}
