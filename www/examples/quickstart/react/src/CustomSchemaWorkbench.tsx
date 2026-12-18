import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  customSchemaFrames,
  type CustomSchemaResult,
} from '../../runtime/workbench-custom-schema';
import { createScriptedRun } from '../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Keep the accepted pickup separate from the failed second check. */
export function CustomSchemaView({
  result,
}: {
  readonly result: CustomSchemaResult;
}) {
  return (
    <>
      <p>{result.instructions || 'Waiting for instructions…'}</p>
      {result.utc && (
        <>
          <strong>9 to 11 a.m. · Valid</strong>
          <dl>
            <div>
              <dt>JSON start</dt>
              <dd>{result.start}</dd>
            </div>
            <div>
              <dt>Date in UTC</dt>
              <dd>{result.utc}</dd>
            </div>
          </dl>
        </>
      )}
      {result.issue && (
        <article data-status="failure">
          <strong>9 to 9 a.m. · Invalid</strong>
          <p>{result.issue}</p>
        </article>
      )}
    </>
  );
}

/** Bind a single local script to the shared Live workbench shell. */
export function CustomSchemaWorkbenchConversation({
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
    const run = createScriptedRun(store, 'custom-schema', customSchemaFrames);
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
            {result?.kind === 'custom-schema' && (
              <CustomSchemaView result={result} />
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
