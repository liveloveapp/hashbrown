import type { WorkbenchStore } from './workbench';
import type {
  ExposeMarkdownResult,
  SchemaInteropResult,
} from './workbench-local-script-results';
import { workbenchScriptedPrompt } from './workbench-lesson-prompts';

type LocalResult = SchemaInteropResult | ExposeMarkdownResult;

/** Advance the actual parser at each tick, so cancellation stops future work. */
export function createScriptedRun(
  store: WorkbenchStore,
  lesson: LocalResult['kind'],
  script: () => Iterator<LocalResult>,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    store.settle('cancelled');
  };
  const send = () => {
    if (timer !== undefined) return;
    store.send(workbenchScriptedPrompt(lesson));
    store.record('source', { source: 'scripted' });
    const frames = script();
    const next = () => {
      try {
        const frame = frames.next();
        if (frame.done) {
          timer = undefined;
          store.settle('complete', 'stop');
          return;
        }
        timer = setTimeout(next, 420);
        store.record('parsed', frame.value);
      } catch {
        clearTimeout(timer);
        timer = undefined;
        store.settle('error');
      }
    };
    next();
  };
  return { send, stop, reset: stop };
}
