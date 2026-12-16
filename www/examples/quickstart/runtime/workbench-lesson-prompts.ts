import type { WorkbenchLessonId } from './workbench-lessons';

/** The fixed input for a scripted browser scenario. */
export function workbenchScriptedPrompt(lesson: string) {
  return lesson === 'tool-grouping'
    ? 'Check my last three orders.'
    : 'Explain the returns policy.';
}

/** Short Live introductions describe the actual first action and the evidence to follow. */
export const lessonPrompts: Record<WorkbenchLessonId, string> = {
  'tool-grouping': 'Three order lookups return two matches and one error.',
  subagents:
    'Two subagents check the return window and receipt policy in parallel.',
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
