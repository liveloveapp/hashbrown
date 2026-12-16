import { effect, type Signal } from '@angular/core';
import { chatResource } from '@hashbrownai/angular';
import {
  createEvidenceTransport,
  type EvidenceLesson,
  observeEvidence,
} from '../../../runtime/workbench-evidence-chat';
import { workbenchScriptedPrompt } from '../../../runtime/workbench-lesson-prompts';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Bind a scripted projection to an Angular chat resource and the local conversation lifecycle. */
export function createEvidenceChat(
  lesson: EvidenceLesson,
  active: Signal<boolean>,
  navigation: Signal<WorkbenchNavigation>,
) {
  let previousError: unknown;
  const stop = () =>
    stopWorkbench(session.store, {
      isLoading: chat.isLoading(),
      isResuming: chat.isResuming(),
      stop: () => chat.stop(),
    });
  const session = createRecipeWorkbenchSession('scripted', active, navigation, {
    send: () => {
      previousError = chat.error();
      const prompt = workbenchScriptedPrompt(lesson.kind);
      chat.sendMessage(session.store.send(prompt));
    },
    stop,
    reset: () => {
      stop();
      chat.setMessages([]);
    },
  });
  const chat = chatResource({
    system: 'Explain the return for order #1041.',
    debounce: 0,
    transport: createEvidenceTransport(session.store, lesson.batches),
  });
  effect(() => {
    if (chat.error()) {
      if (chat.error() !== previousError) session.store.settle('error');
      return;
    }
    observeEvidence(
      session.store,
      lesson.project,
      chat.value(),
      chat.isLoading(),
      chat.lastRunFinishReason(),
    );
  });
  return session;
}
