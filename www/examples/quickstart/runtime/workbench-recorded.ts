import type { WorkbenchFrame } from './workbench';
import type { WorkbenchLessonId } from './workbench-lessons';
import { workbenchActionLabels } from './workbench-recipes';

/** Read-only view data. No SDK client, executor or application callbacks are needed. */
export interface RecordedResult {
  readonly scenario?: WorkbenchFrame['release'];
  readonly facts: readonly { label: string; value: string; status?: number }[];
  readonly rows?: Extract<
    WorkbenchFrame['release'],
    { kind: 'tool-grouping' }
  >['rows'];
  readonly runs?: Extract<
    WorkbenchFrame['release'],
    { kind: 'subagents' }
  >['runs'];
  readonly plan?: { title: string; steps: string[] };
  readonly text?: string;
  readonly code?: string;
  readonly suggestions?: readonly { title: string; reason: string }[];
}

function card(props: WorkbenchFrame['props'] | undefined) {
  return props && (props.title || props.steps?.length)
    ? { title: props.title ?? '', steps: [...(props.steps ?? [])] }
    : undefined;
}

/** Render only fields already present at the selected event, never a later snapshot. */
export function recordedResult(
  lesson: WorkbenchLessonId,
  frame?: WorkbenchFrame | null,
): RecordedResult | null {
  if (!frame) return null;
  const facts: { label: string; value: string }[] = [];
  const fact = (label: string, value: string | number | undefined | null) => {
    if (value !== undefined && value !== null && value !== '')
      facts.push({ label, value: String(value) });
  };
  const {
    history,
    application,
    workflow,
    production,
    javascript,
    recipe,
    decision,
  } = frame;
  const last = frame.messages.at(-1);
  const answer = last?.role === 'assistant' ? last.content : undefined;
  const confidence = (value: number) => Math.round(value * 100) + '%';
  if (
    frame.release?.kind === lesson &&
    lesson !== 'tool-grouping' &&
    lesson !== 'subagents' &&
    lesson !== 'http-retries'
  )
    return { facts, scenario: frame.release };
  if (lesson === 'tool-grouping' && frame.release?.kind === lesson)
    return { facts, rows: frame.release.rows };
  if (lesson === 'subagents' && frame.release?.kind === lesson)
    return { facts, runs: frame.release.runs };
  if (lesson === 'http-retries' && frame.release?.kind === lesson)
    return {
      facts: frame.release.statuses.map((status, index) => ({
        label: 'Attempt ' + (index + 1),
        value: 'HTTP ' + status,
        status,
      })),
      text:
        frame.release.retryAfter === 6 && frame.status === 'error'
          ? 'Retry skipped. A 6 s wait exceeds the 5 s budget.'
          : frame.release.reply,
    };
  if (lesson === 'production-recovery') {
    fact('Recovery', production?.disposition);
    fact('Revision', production?.application?.revision);
    return {
      facts,
      plan: card(production?.application?.plan),
      text: production?.operation,
    };
  }
  if (lesson === 'javascript-runtime') {
    fact('QuickJS', javascript?.status);
    if (javascript?.calls.length) fact('Host calls', javascript.calls.length);
    return {
      facts,
      code:
        javascript?.outcome !== undefined
          ? JSON.stringify(javascript.outcome, null, 2)
          : (javascript?.code ?? frame.messages.at(-1)?.content),
    };
  }
  if (frame.status === 'error' || frame.status === 'cancelled') {
    fact('Run', frame.status === 'error' ? 'Failed' : 'Cancelled');
    return { facts, code: frame.json || undefined };
  }
  if (lesson === 'json-parser' || lesson === 'natural-forms') {
    const draft = history?.authoring;
    if (lesson === 'json-parser') {
      fact('Source', draft?.source);
      if (draft)
        fact(
          'Parser',
          draft.parser.error
            ? 'Error'
            : draft.parser.complete
              ? 'Complete'
              : 'Partial',
        );
      return {
        facts,
        plan: card(draft?.document),
        code: draft?.document
          ? undefined
          : JSON.stringify(draft?.parser.value, null, 2),
      };
    }
    fact(
      'Draft',
      draft?.applied
        ? 'Applied'
        : draft?.reviewed
          ? 'In review'
          : draft?.source,
    );
    fact('Revision', application.revision);
    return {
      facts,
      plan: card(draft?.reviewed ?? draft?.document),
      code: draft?.reviewed || draft?.document ? undefined : draft?.json,
    };
  }
  if (history) {
    const { app, sdk, agent } = history;
    const op = app.server?.operations.at(-1);
    if (op) fact(op.method, op.status);
    if (app.server) fact('Version', app.server.version);
    if (lesson === 'save-text-conversations') fact('Slot', app.selectedSlot);
    if (agent) fact('Handler', agent.handler);
    if (lesson !== 'agent-decisions') fact('Messages', sdk.messages.length);
    const message = sdk.messages.at(-1);
    const content =
      message?.['role'] === 'assistant' ? message['content'] : undefined;
    return { facts, text: typeof content === 'string' ? content : undefined };
  }
  if (workflow) {
    if (lesson === 'shared-state') {
      fact('State', workflow.state?.status);
      fact('Plan', workflow.state?.planTitle);
    }
    if (lesson === 'activities') fact('Activities', workflow.activities.length);
    if (workflow.pendingInterrupts) fact('Approval', 'Pending');
    return { facts, text: answer };
  }
  if (lesson === 'conversation' || lesson === 'system-instructions')
    return { facts, text: answer };
  if (lesson === 'decisions') {
    if (decision) {
      fact('Suggested', workbenchActionLabels[decision.nextAction]);
      fact('Confidence', confidence(decision.confidence));
    }
    if (application.nextAction)
      fact('Applied', workbenchActionLabels[application.nextAction]);
    return { facts, plan: card(application.plan) };
  }
  if (lesson === 'predictions') {
    const suggestions =
      recipe?.kind === 'predictions'
        ? recipe.suggestions
            .filter(
              (item) =>
                !frame.dismissedPredictions?.includes(item.actionId) &&
                !application.acceptedActions?.includes(item.actionId),
            )
            .map((item) => ({
              title: workbenchActionLabels[item.actionId],
              reason: item.reason,
            }))
        : undefined;
    if (application.acceptedActions?.length)
      fact(
        'Accepted',
        application.acceptedActions
          .map((item) => workbenchActionLabels[item])
          .join(', '),
      );
    return { facts, suggestions };
  }
  if (lesson === 'ui-selection') {
    if (recipe?.kind === 'selection') {
      fact('Candidate', recipe.selected.join(', ') || 'None');
      fact('Confidence', confidence(recipe.confidence));
    }
    const view = application.selectedView;
    fact('Displayed', view);
    return {
      facts,
      plan: view === 'steps' ? card(application.plan) : undefined,
      text: view === 'summary' ? application.plan?.title : undefined,
    };
  }
  if (frame.localModel) fact('Local model', frame.localModel.state);
  // The completed step already labels the result as a read-only PlanReading.
  if (
    frame.uiComponent &&
    !(frame.uiComponent === 'PlanReading' && frame.kind === 'complete')
  )
    fact('Component', frame.uiComponent);
  if (frame.kind === 'accept') fact('Saved revision', application.revision);
  const plan = card(frame.props);
  return { facts, plan, code: plan ? undefined : frame.json || undefined };
}
