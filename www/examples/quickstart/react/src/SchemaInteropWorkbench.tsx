import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  schemaInteropFrames,
  type SchemaInteropResult,
} from '../../runtime/workbench-schema-interop';
import { createScriptedRun } from '../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Render the decision only once the lookup actually returns. */
export function SchemaInteropView({
  result,
}: {
  readonly result: SchemaInteropResult;
}) {
  return (
    <>
      <dl>
        <div>
          <dt>Order ID</dt>
          <dd>{result.orderId || 'Required string'}</dd>
        </div>
        {result.stage !== 'schema' && (
          <div>
            <dt>Draft 7</dt>
            <dd>{result.stage === 'parse' ? 'Incomplete' : 'Valid'}</dd>
          </div>
        )}
        {result.decision && (
          <div>
            <dt>Account check</dt>
            <dd>Passed</dd>
          </div>
        )}
      </dl>
      {result.decision && (
        <p>
          <strong>{result.decision}</strong>
        </p>
      )}
      {result.blocked && (
        <article data-status="failure">
          <strong>{result.blocked} · Rejected</strong>
          <p>Order belongs to another account. Lookup skipped.</p>
        </article>
      )}
    </>
  );
}

/** Bind a single local script to the shared Live workbench shell. */
export function SchemaInteropWorkbenchConversation({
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
  useLayoutEffect(() => {
    const run = createScriptedRun(store, 'schema-interop', schemaInteropFrames);
    commands.current = run;
    return run.stop;
  }, [store, commands]);
  const frame = snapshot.frame;
  const result = frame?.release;
  return (
    <>
      <div ref={host} />
      {live &&
        createPortal(
          <div className="wb-recorded-result">
            {result?.kind === 'schema-interop' && (
              <SchemaInteropView result={result} />
            )}
            {frame?.status === 'error' && (
              <p role="alert">The scripted run failed.</p>
            )}
            {frame?.status === 'cancelled' && <p role="status">Run stopped.</p>}
          </div>,
          live,
        )}
    </>
  );
}
