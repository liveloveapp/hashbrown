import { useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  schemaInteropFrames,
  type SchemaInteropResult,
} from '../../runtime/workbench-schema-interop';
import { createScriptedRun } from '../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Compare the same pickup inputs across all three schema libraries. */
export function SchemaInteropView({
  result,
}: {
  readonly result: SchemaInteropResult;
}) {
  return (
    <table className="wb-pickup-comparison" aria-label="Pickup validation">
      <thead>
        <tr>
          <th scope="col">Input</th>
          <th scope="col">Skillet</th>
          <th scope="col">Zod</th>
          <th scope="col">ArkType</th>
        </tr>
      </thead>
      <tbody>
        {result.rows.map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            <td data-different={row.skillet !== row.zod}>{row.skillet}</td>
            <td>{row.zod}</td>
            <td data-different={row.ark !== row.zod}>{row.ark}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
