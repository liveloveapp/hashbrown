import type { RunAgentInput } from '@ag-ui/core';
import type { ResponseCreateParamsStreaming } from 'openai/resources/responses/responses';
import { isWorkbenchPlan } from '../runtime/workbench';
import type { WorkbenchLessonId } from '../runtime/workbench-lessons';

function contextRevision(
  content: string,
  lesson?: WorkbenchLessonId,
): number | undefined {
  try {
    const value: unknown = JSON.parse(content);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    const context = value as Record<string, unknown>;
    return Object.keys(context).every((key) => {
      if (key === 'revision' || key === 'plan') return true;
      // The text and form clients also serialize their idle application fields.
      if (lesson !== 'prose' && lesson !== 'natural-forms') return false;
      if (key === 'nextAction') return context[key] === null;
      if (lesson !== 'prose') return false;
      if (key === 'selectedView') return context[key] === null;
      return (
        key === 'acceptedActions' &&
        Array.isArray(context[key]) &&
        context[key].length === 0
      );
    }) &&
      Number.isSafeInteger(context['revision']) &&
      Number(context['revision']) >= 0 &&
      (context['plan'] === null || isWorkbenchPlan(context['plan']))
      ? Number(context['revision'])
      : undefined;
  } catch {
    return;
  }
}

function currentContext(
  messages: RunAgentInput['messages'],
  lesson?: WorkbenchLessonId,
) {
  const latestUser = messages.reduce(
    (latest, message, index) => (message.role === 'user' ? index : latest),
    -1,
  );
  if (latestUser < 0) return;
  const calls = new Set<string>();
  for (const message of messages.slice(latestUser + 1)) {
    if (message.role === 'assistant') {
      for (const call of message.toolCalls ?? []) {
        if (call.type === 'function' && call.function.name === 'readContext')
          calls.add(call.id);
      }
    }
    if (
      message.role === 'tool' &&
      calls.has(message.toolCallId) &&
      message.error === undefined &&
      typeof message.content === 'string'
    ) {
      const revision = contextRevision(message.content, lesson);
      if (revision !== undefined) return { revision, latestUser };
    }
  }
}

/** Keep earlier generated drafts out of a form revision once the browser has supplied an applied plan. */
export function workbenchFormMessages(messages: RunAgentInput['messages']) {
  const context = currentContext(messages, 'natural-forms');
  return context && context.revision > 0
    ? messages.slice(context.latestUser)
    : messages;
}

/** Require one fresh read in lessons whose server-owned tool catalog exposes readContext. */
export function applyWorkbenchUiToolPolicy(
  options: ResponseCreateParamsStreaming,
  input: RunAgentInput,
  lessonId?: WorkbenchLessonId,
): ResponseCreateParamsStreaming {
  if (
    lessonId !== 'ui-kits' &&
    lessonId !== 'ui-chatbot' &&
    !input.tools.some((tool) => tool.name === 'readContext')
  )
    return options;
  return {
    ...options,
    tool_choice: currentContext(input.messages, lessonId)
      ? 'none'
      : { type: 'function', name: 'readContext' },
    parallel_tool_calls: false,
  };
}
