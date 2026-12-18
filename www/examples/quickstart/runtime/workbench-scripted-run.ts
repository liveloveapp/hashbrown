import type { WorkbenchStore } from './workbench';
import type {
  CustomSchemaResult,
  ExposeMarkdownResult,
  SchemaInteropResult,
} from './workbench-local-script-results';
import { workbenchScriptedPrompt } from './workbench-lesson-prompts';

type LocalResult =
  CustomSchemaResult | SchemaInteropResult | ExposeMarkdownResult;

/** Advance the actual parser at each tick, so cancellation stops future work. */
export function createScriptedRun(
  store: WorkbenchStore,
  lesson: LocalResult['kind'],
  script: () => Iterator<LocalResult> | AsyncIterator<LocalResult>,
) {
  let active: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (!active) return;
    active.abort();
    active = undefined;
    clearTimeout(timer);
    store.settle('cancelled');
  };
  const send = () => {
    if (active) return;
    const run = new AbortController();
    active = run;
    store.send(workbenchScriptedPrompt(lesson));
    store.record('source', { source: 'scripted' });
    const frames = script();
    const next = async () => {
      try {
        const pending = frames.next();
        const frame = pending instanceof Promise ? await pending : pending;
        if (run.signal.aborted) return;
        if (frame.done) {
          active = undefined;
          store.settle('complete', 'stop');
          return;
        }
        timer = setTimeout(next, 420);
        store.record('parsed', frame.value);
      } catch {
        if (run.signal.aborted) return;
        clearTimeout(timer);
        active = undefined;
        store.settle('error');
      }
    };
    void next();
  };
  return { send, stop, reset: stop };
}
