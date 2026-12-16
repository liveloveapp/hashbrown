import { useChat } from '@hashbrownai/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  createEvidenceTransport,
  type EvidenceLesson,
  observeEvidence,
} from '../../runtime/workbench-evidence-chat';
import { workbenchScriptedPrompt } from '../../runtime/workbench-lesson-prompts';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../runtime/workbench-view';
import { useRecipeWorkbench } from './RecipeWorkbenchShell';

/** Bind a scripted projection to the same React chat and cancellation lifecycle as Live. */
export function useEvidenceChat(
  lesson: EvidenceLesson,
  active: boolean,
  navigation: WorkbenchNavigation,
) {
  const { store, snapshot, host, live, commands } = useRecipeWorkbench(
    'scripted',
    active,
    navigation,
  );
  const [transport] = useState(() =>
    createEvidenceTransport(store, lesson.batches),
  );
  const chat = useChat({
    system: 'Explain the return for order #1041.',
    debounceTime: 0,
    transport,
  });
  const previousError = useRef<unknown>(undefined);
  useLayoutEffect(() => {
    const stop = () => stopWorkbench(store, chat);
    commands.current = {
      send: () => {
        previousError.current = chat.error;
        const prompt = workbenchScriptedPrompt(lesson.kind);
        chat.sendMessage(store.send(prompt));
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
    observeEvidence(
      store,
      lesson.project,
      chat.messages,
      chat.isLoading,
      chat.lastRunFinishReason,
    );
  }, [
    store,
    lesson,
    chat.messages,
    chat.isLoading,
    chat.lastRunFinishReason,
    chat.error,
  ]);
  return { host, live, frame: snapshot.frame };
}
