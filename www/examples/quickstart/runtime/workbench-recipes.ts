import { createSelectionSchema, s } from '@hashbrownai/core';

/** Application-owned actions available to predictions and decisions. */
export type WorkbenchActionId = 'record' | 'review' | 'clarify';
/** Application-owned candidate view identifier. */
export type WorkbenchViewId = 'summary' | 'steps';
/** The actual SDK reference-selection callback, normalized for capture. */
export interface WorkbenchCitation {
  readonly id: string;
  readonly number: number;
  readonly url: string;
}
/** A bounded proposal for one application action. */
export interface WorkbenchPrediction {
  readonly actionId: WorkbenchActionId;
  readonly reason: string;
}
/** A structured completion for one explicit application context. */
export interface WorkbenchPredictions {
  readonly contextId: string;
  readonly suggestions: readonly WorkbenchPrediction[];
}
/** Immutable, framework-independent observations of the three recipe SDKs. */
export type WorkbenchRecipe =
  | { readonly kind: 'text'; readonly markdown: string }
  | {
      readonly kind: 'predictions';
      readonly contextId: string;
      readonly suggestions: readonly WorkbenchPrediction[];
    }
  | {
      readonly kind: 'selection';
      readonly selected: readonly WorkbenchViewId[];
      readonly confidence: number;
    };
/** Public labels for the app-owned action catalogue. */
export const workbenchActionLabels: Readonly<
  Record<WorkbenchActionId, string>
> = {
  record: 'Record the demo',
  review: 'Review the demo',
  clarify: 'Clarify progress',
};
/** Candidate contracts; implementations and plan props remain application-owned. */
export const workbenchSelectionOptions = [
  {
    id: 'summary',
    description:
      'Show the plan title and a brief overview of the two-step plan.',
  },
  {
    id: 'steps',
    description: 'Show the plan as an ordered list of its two steps.',
  },
] as const;
/** The same single-candidate questions used by both framework SDKs and the provider. */
export const workbenchSelectionSchema = createSelectionSchema(
  workbenchSelectionOptions,
  'one',
);
/** Minimum confidence required for explicitly applying a model-selected view. */
export const workbenchSelectionMinConfidence = 0.75;
/** Illustrative policy URL supplied by the user, never fetched by the workbench. */
export const workbenchMarkdownSource = 'https://example.com/returns';
/** Server-owned text policy, using the genuine chat protocol and browser context tool. */
export const workbenchTextSystem = `Before every answer call readContext exactly once. Answer the user’s topic directly in concise Markdown with a heading. Use the application plan only when relevant.
Project context: Hashbrown is an open source framework for building streaming generative UI in React and Angular. The model selects components exposed by the developer. Hashbrown validates their props against schemas and the framework renders them. Project docs: https://hashbrown.dev.
When the user asks for a citation or supplies a relevant URL, use a Markdown footnote. Place [^1] immediately after the supported statement and end with a blank line followed by [^1]: <supplied URL> on its own line, replacing the placeholder with the exact URL without angle brackets. Use only URLs supplied by the user or the project docs for Hashbrown. Never invent sources or claim retrieval, verification or application changes.
For questions about sample order ORD-1041, the return policy allows returns within 30 days with a receipt. No purchase date is available. Do not claim the order is still inside the window.
When asked if the user can return ORD-1041 with a citation, start with "## Returning ORD-1041", then a blank line and one sentence explaining both requirements. Emphasize **30 days** and place [^1] after the last requirement. End with a blank line and this exact definition: [^1]: ${workbenchMarkdownSource}
For the follow-up return checklist, start with "## Return checklist", then a blank line and three numbered sentences. Start with "1. Check the purchase date on your receipt." Then compare it with the 30-day window and explain how to keep proof of purchase. Use plain text within each item. Do not invent additional requirements.
Keep replies under 120 words. When asked to shorten, use under 70 words and retain the original footnotes.`;
/** Server-owned completion policy; current input is an application snapshot, not chat history. */
export const workbenchPredictionsSystem =
  'Return the input contextId and zero to three unique catalogue action IDs record, review, clarify with concise nonempty reasons of at most 140 characters. Suggest record when the outline is ready, review when the demo is recorded, clarify when progress is unclear. Exclude all acceptedActions. Suggestions never apply actions. Do not call tools.';
/** Server-owned candidate-selection policy. */
export const workbenchSelectionSystem =
  'Choose summary for an overview and steps for an ordered list of the application-owned two-step plan. Choose only a supplied candidate. Selection does not apply the view; the user explicitly chooses it.';
/** Structured completion schema; application validation enforces bounds and uniqueness. */
export const workbenchPredictionsSchema = s.object(
  'Current-context predictive suggestions',
  {
    contextId: s.string('Copy the current input contextId exactly'),
    suggestions: s.array(
      'Zero to three unique suggestions excluding accepted actions',
      s.object('A catalogue action proposal', {
        actionId: s.enumeration('Application action', workbenchActionLabels),
        reason: s.string('Nonempty concise reason, at most 140 characters'),
      }),
    ),
  },
);
/** Explicit first and follow-up prompts used by both framework recipe clients. */
export const workbenchRecipePrompts = {
  prose: [
    'Can I return order ORD-1041? Cite https://example.com/returns.',
    'Write a step-by-step return checklist for ORD-1041.',
  ],
  predictions: [
    'The outline is ready. Suggest the next useful action.',
    'The demo is recorded. Suggest the next action, excluding accepted actions.',
  ],
  'ui-selection': [
    'Show an overview of the plan.',
    'Show the plan as ordered steps.',
  ],
} as const;
/** Validates the bounded prediction contract before any application write. */
export function isWorkbenchPredictions(
  value: unknown,
): value is WorkbenchPredictions {
  if (!value || typeof value !== 'object') return false;
  const raw = value as Record<string, unknown>;
  if (
    typeof raw['contextId'] !== 'string' ||
    !raw['contextId'].trim() ||
    raw['contextId'].length > 100 ||
    !Array.isArray(raw['suggestions']) ||
    raw['suggestions'].length > 3
  )
    return false;
  const seen = new Set<string>();
  return raw['suggestions'].every((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const proposal = item as Record<string, unknown>;
    const id = proposal['actionId'];
    if (
      typeof id !== 'string' ||
      !Object.hasOwn(workbenchActionLabels, id) ||
      seen.has(id) ||
      typeof proposal['reason'] !== 'string' ||
      !proposal['reason'].trim() ||
      proposal['reason'].length > 140
    )
      return false;
    seen.add(id);
    return true;
  });
}
/** Validates plain recipe observations, never accepting framework elements or runtime objects. */
export function isWorkbenchRecipe(value: unknown): value is WorkbenchRecipe {
  if (!value || typeof value !== 'object') return false;
  const raw = value as Record<string, unknown>;
  if (raw['kind'] === 'text')
    return (
      typeof raw['markdown'] === 'string' && raw['markdown'].length <= 128_000
    );
  if (raw['kind'] === 'predictions') return isWorkbenchPredictions(value);
  return (
    raw['kind'] === 'selection' &&
    Array.isArray(raw['selected']) &&
    raw['selected'].length <= 1 &&
    raw['selected'].every(
      (id: unknown) => id === 'summary' || id === 'steps',
    ) &&
    typeof raw['confidence'] === 'number' &&
    Number.isFinite(raw['confidence']) &&
    raw['confidence'] >= 0 &&
    raw['confidence'] <= 1
  );
}
