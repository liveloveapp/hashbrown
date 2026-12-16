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
  'schema-interop': {
    prompt: 'Can I return order ORD-1041?',
    source: 'Scripted tool arguments',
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

/** Short Live introductions describe the actual first action and the evidence to follow. */
export const lessonPrompts: Record<WorkbenchLessonId, string> = {
  'schema-interop': 'Compare the model schema with the order ownership check.',
  'conversation-recovery':
    'Recover a return label after the original connection drops.',
  'expose-markdown':
    'The model supplies Markdown. The application configures citations.',
  'sources-attribution': 'Trace each return requirement to its source.',
  'provider-code-execution':
    'Inspect a provider calculation and its generated refund file.',
  'tool-grouping': 'Three order lookups return two matches and one error.',
  subagents:
    'Two calls to Returns check the return window and receipt requirement in parallel.',
  'http-retries': 'The endpoint rejects the first attempt with HTTP 429.',
  tools: 'Draft a plan, then accept it to use it in a follow-up.',
  prose: 'Include a URL to try inline citations.',
  'first-plan': 'Describe a goal to stream a two-step plan.',
  conversation: 'Name your plan, then ask about it in a follow-up.',
  'system-instructions':
    'Send the sample prompt to compare browser instructions with server policy.',
  'generative-ui':
    'Describe a plan, then review the proposed card before accepting it.',
  'structured-output':
    'Ask for a plan to see the typed fields that drive the card.',
  streaming:
    'Send the sample prompt to follow the title and steps as they arrive.',
  schemas: 'Generate a plan to compare its fields with the response schema.',
  debugging: 'Send a denied request, then clear the denial and retry.',
  'request-transformation':
    'Send a prompt to compare the incoming and transformed requests.',
  decisions: 'Ask what should happen next, then review the suggested action.',
  predictions: 'Generate suggestions based on the current plan.',
  'ui-selection':
    'Describe what you need to see, then review the proposed view.',
  'ui-kits': 'Ask for a plan to see which registered card renders it.',
  'ui-chatbot': 'Accept a proposal, then ask the assistant to read it back.',
  'message-history':
    'Start a conversation to keep, clear and restore its messages.',
  'save-text-conversations': 'Select a slot to load or save a conversation.',
  'agent-decisions': 'Send a request and follow it to the selected handler.',
  'json-parser':
    'Send the prompt to compare raw JSON with the parsed document.',
  'natural-forms': 'Generate a draft, review its fields and apply your edits.',
  'shared-state':
    'Edit the plan title and follow the shared state during a reply.',
  activities: 'Ask for an explanation to follow the agent’s progress.',
  interrupts: 'Send the sample prompt, then respond to the approval request.',
  'javascript-runtime': 'Choose a script to run in QuickJS.',
  'local-models':
    'Check browser support and prepare the local model before sending.',
  'public-endpoint': 'Check access and start a local demo session.',
  'server-threads': 'Load a saved thread before sending a follow-up.',
  'production-recovery':
    'Attach the thread to inspect and resume a pending run.',
};

/** Run choices reflect whether the user can edit input or vary a scenario. */
export function workbenchRunChoice(lesson: string) {
  if (!isScriptedLesson(lesson)) return 'Live';
  return lesson === 'http-retries' || lesson === 'conversation-recovery'
    ? 'Scenarios'
    : null;
}
