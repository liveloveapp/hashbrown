import { exposeMarkdown } from '@hashbrownai/react';
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  exposeMarkdownFrames,
  type ExposeMarkdownResult,
} from '../../runtime/workbench-expose-markdown';
import { createScriptedRun } from '../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Reset a selected citation when playback returns to an unfinished stream. */
export function ExposeMarkdownView({
  result,
}: {
  readonly result: ExposeMarkdownResult;
}) {
  return (
    <PolicyParagraph
      key={result.children.complete ? 'finished' : 'streaming'}
      result={result}
    />
  );
}

function PolicyParagraph({
  result,
}: {
  readonly result: ExposeMarkdownResult;
}) {
  const [source, setSource] = useState<string>();
  const [Markdown] = useState(
    () =>
      exposeMarkdown({
        className: 'wb-markdown',
        caret: true,
        segmenter: false,
        citations: true,
        onCitationClick(event, citation) {
          event.preventDefault();
          setSource(citation.url);
        },
      }).component,
  );
  return (
    <>
      <Markdown>{result.children}</Markdown>
      {result.children.complete && source && (
        <p role="status">Return policy · {source}</p>
      )}
    </>
  );
}

/** Bind a single local script to the shared Live workbench shell. */
export function ExposeMarkdownWorkbenchConversation({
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
    const run = createScriptedRun(
      store,
      'expose-markdown',
      exposeMarkdownFrames,
    );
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
            {result?.kind === 'expose-markdown' && (
              <ExposeMarkdownView result={result} />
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
