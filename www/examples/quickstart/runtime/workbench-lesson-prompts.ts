import type { WorkbenchLessonId } from './workbench-lessons';

import type { WorkbenchReleaseResult } from './workbench-release-result';

const scripted: Record<
  WorkbenchReleaseResult['kind'],
  { prompt: string; source: string }
> = {
  'tool-grouping': {
    prompt: 'Check my last three orders.',
    source: 'Scripted AG-UI events',
  },
  subagents: {
    prompt: 'Explain the returns policy.',
    source: 'Scripted AG-UI events',
  },
  'http-retries': {
    prompt: 'Explain the returns policy.',
    source: 'Scripted HTTP endpoint',
  },
  'custom-schema': {
    prompt: 'Check a pickup from 9 to 11 a.m. and try ending it at 9.',
    source: 'Scripted pickup windows',
  },
  'schema-interop': {
    prompt: 'Compare the pickup window in Skillet, Zod and ArkType.',
    source: 'Scripted pickup inputs',
  },
  'conversation-recovery': {
    prompt: 'Create a return label for order #1041.',
    source: 'Scripted recovery snapshot',
  },
  'expose-markdown': {
    prompt: 'Explain the returns policy.',
    source: 'Scripted Markdown',
  },
  'sources-attribution': {
    prompt: 'What do I need to return order #1041?',
    source: 'Scripted source events',
  },
  'provider-code-execution': {
    prompt: 'Calculate the refund for order #1041.',
    source: 'Scripted Code Interpreter events',
  },
};

/** Narrow a lesson ID to the set of in-browser scenarios. */
export function isScriptedLesson(
  lesson: string,
): lesson is WorkbenchReleaseResult['kind'] {
  return Object.hasOwn(scripted, lesson);
}

/** The fixed input for a scripted browser scenario. */
export function workbenchScriptedPrompt(lesson: string) {
  if (!isScriptedLesson(lesson))
    throw new Error('Unknown scripted lesson: ' + lesson);
  return scripted[lesson].prompt;
}

/** Identify the scripted input even when the SDK renders a real result. */
export function workbenchScriptedSource(
  lesson: WorkbenchReleaseResult['kind'],
) {
  return scripted[lesson].source;
}

/** The behavior to look for in each lesson's result. */
export const lessonPrompts: Record<WorkbenchLessonId, string> = {
  'custom-schema':
    'Skillet converts timestamps to dates and rejects a pickup that ends when it starts.',
  'schema-interop':
    'The same three schemas agree on the pickup window but handle missing offsets and extra precision differently.',
  'conversation-recovery':
    'A carrier receipt lets the app recover a label without issuing a second one.',
  'expose-markdown':
    'The model supplies Markdown children. The app controls citations and the caret.',
  'sources-attribution':
    'Two answers can share a source and still keep separate attributions.',
  'provider-code-execution':
    'Scripted provider events carry code, its output and a file reference. The browser displays all three.',
  'tool-grouping':
    'Hashbrown groups two successful lookups and keeps the failed order visible.',
  subagents:
    'Two Returns calls finish out of order. Each run ID links a reply to the right call.',
  'http-retries':
    'Retry-After sets the delay. The retry budget limits how long the app can wait.',
  tools: 'The model calls readContext to read the last plan you accepted.',
  prose: 'Hashbrown connects a citation to its URL as the Markdown streams in.',
  'first-plan':
    'The model fills a two-step plan card. The preview leaves app state unchanged.',
  conversation:
    'Hashbrown includes earlier messages when the model answers a follow-up.',
  'system-instructions':
    'The server replaces the browser’s garden instructions with its own demo plan.',
  'generative-ui':
    'The model selects a registered card. Only accepting it changes the plan.',
  'structured-output':
    'The model returns typed fields. The app decides how to display them.',
  streaming:
    'The title streams as text. Each step appears once its string is complete.',
  schemas:
    'The response schema defines the title and steps the model can return.',
  debugging:
    'A denied request stops before the model runs. The retry has its own HTTP response.',
  'request-transformation':
    'The server adds policy to the provider request while preserving the conversation.',
  decisions:
    'The model scores a suggested action. The app waits for your choice.',
  predictions: 'A context ID ties suggestions to the plan that prompted them.',
  'ui-selection':
    'A confidence threshold determines whether the app suggests a view. You can still choose one.',
  'ui-kits':
    'The component kit limits the model to a summary card or an ordered list.',
  'ui-chatbot':
    'The follow-up displays the accepted plan without creating another revision.',
  'message-history':
    'The next request includes only the messages retained in SDK history.',
  'save-text-conversations':
    'Selecting a saved conversation leaves the current chat intact until you load it.',
  'agent-decisions':
    'The model proposes a route. A server handler replies or asks for clarification.',
  'json-parser':
    'Partial fields appear before the app can validate the complete JSON document.',
  'natural-forms':
    'The model drafts a plan. Only applying the reviewed fields updates the app.',
  'shared-state':
    'The agent receives the current plan title and updates its status as the reply streams.',
  activities:
    'Activity events report the agent’s progress without executing the plan.',
  interrupts:
    'The agent pauses for approval. Hashbrown sends the answers on the same turn.',
  'javascript-runtime':
    'QuickJS runs JavaScript against the functions the app exposes. No model is involved.',
  'local-models':
    'Chrome runs the model on device. Hashbrown streams the result into a plan card.',
  'public-endpoint':
    'The server checks the session and thread owner before allowing access.',
  'server-threads':
    'A version check protects a newer save when two sessions edit the same thread.',
  'production-recovery':
    'Attach the thread to restore a pending approval. The server records a receipt when the plan is applied.',
};

/** Run choices reflect whether the user can edit input or vary a scenario. */
export function workbenchRunChoice(lesson: string) {
  if (!isScriptedLesson(lesson)) return 'Live';
  return lesson === 'http-retries' || lesson === 'conversation-recovery'
    ? 'Scenarios'
    : null;
}
