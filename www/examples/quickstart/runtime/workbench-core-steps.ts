import { sameWorkbenchPlan, type WorkbenchFrame } from './workbench';
import { isRecord } from './workbench-capture';
import type { WorkbenchLessonId } from './workbench-lessons';
import type { TurnEvidence, TurnFrame } from './workbench-result-steps';
import {
  workbenchDemoDenial,
  workbenchDemoRecovery,
} from './workbench-requests';

type Focus = Parameters<TurnEvidence['add']>[1];

/** Keep the inspected value on the same frame as its teaching point. */
function step(
  evidence: TurnEvidence,
  item: TurnFrame,
  focus: Focus,
  actor: string,
  title: string,
  explanation: string,
  label: string,
  data: unknown,
  summary: string,
) {
  evidence.add(item, focus, actor, title, explanation, undefined, {
    label,
    data,
    summary,
    language: typeof data === 'string' ? 'text' : 'json',
  });
}

function field(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function requestMessages(input: unknown): readonly Record<string, unknown>[] {
  const messages = field(input, 'messages');
  return Array.isArray(messages) ? messages.filter(isRecord) : [];
}

function chunk({ frame }: TurnFrame) {
  return (
    frame.kind === 'event' &&
    field(frame.payload, 'type') === 'TEXT_MESSAGE_CONTENT' &&
    !!frame.json
  );
}

function custom(frame: WorkbenchFrame, name: string) {
  return (
    frame.kind === 'event' &&
    field(frame.payload, 'type') === 'CUSTOM' &&
    field(frame.payload, 'name') === 'workbench.' + name
  );
}

function textSteps(lesson: WorkbenchLessonId, e: TurnEvidence) {
  const request = e.frames.find(({ frame }) => frame.kind === 'request');
  const messages = requestMessages(field(request?.frame.payload, 'input'));
  if (lesson === 'system-instructions') {
    const system = messages.find((m) => m['role'] === 'system')?.['content'];
    if (request && typeof system === 'string')
      step(
        e,
        request,
        'request',
        'Browser',
        'Declares a system message',
        'The client includes this instruction with the conversation.',
        'Client instruction',
        system,
        'System message from the browser',
      );
    const mapped = e.frames.find(
      ({ frame }) => custom(frame, lesson) && frame.instructions,
    );
    if (mapped?.frame.instructions)
      step(
        e,
        mapped,
        'policy',
        'Server',
        'Applies the server policy',
        'The adapter records the public instructions it passes to the provider.',
        'Provider instructions',
        mapped.frame.instructions,
        mapped.frame.instructions.origin,
      );
  } else if (request) {
    const exchange = messages.filter(
      (m) => m['role'] === 'assistant' || m['role'] === 'user',
    );
    const retained = exchange.length - 1;
    if (exchange.length)
      step(
        e,
        request,
        'request',
        'Hashbrown',
        retained ? 'Includes the conversation' : 'Sends the first message',
        'The request carries the current prompt and any earlier messages.',
        'Conversation',
        exchange,
        retained
          ? retained + ' earlier messages and the new prompt'
          : 'One user message',
      );
  }
  const first = e.frames.find(chunk);
  if (first)
    step(
      e,
      first,
      'response',
      'Model',
      'Starts the reply',
      'The first text chunk arrives before the answer is complete.',
      'Incoming text',
      first.frame.json,
      first.frame.json,
    );
  const parsed = e.frames.find(
    ({ frame, index }) =>
      index > (first?.index ?? -1) &&
      frame.kind === 'parsed' &&
      frame.recipe?.kind === 'text' &&
      frame.recipe.markdown.length > (first?.frame.json.length ?? 0),
  );
  if (parsed?.frame.recipe?.kind === 'text')
    step(
      e,
      parsed,
      'parse',
      'Hashbrown',
      'Builds the assistant message',
      'Hashbrown joins the text chunks into a growing reply.',
      'Text so far',
      parsed.frame.recipe.markdown,
      'Partial assistant message',
    );
  const reply = e.complete?.frame.recipe;
  if (e.complete && reply?.kind === 'text' && reply.markdown)
    step(
      e,
      e.complete,
      'render',
      'Renderer',
      'Displays the reply',
      e.framework +
        ' shows the completed assistant message in the conversation.',
      'Assistant message',
      reply.markdown,
      'Completed text reply',
    );
}

function schema(input: unknown) {
  return field(
    field(field(input, 'forwardedProps'), 'hashbrown'),
    'responseSchema',
  );
}

function planRequest(lesson: WorkbenchLessonId, e: TurnEvidence) {
  const request = e.frames.find(({ frame }) => frame.kind === 'request');
  if (lesson === 'ui-kits' || lesson === 'ui-chatbot') {
    const kit =
      e.frames.find(({ frame }) => frame.kind === 'kit' && frame.uiKit) ??
      request;
    const registry = kit?.frame.uiKit;
    if (kit && registry)
      step(
        e,
        kit,
        'schema',
        'Hashbrown',
        'Exposes the component kit',
        'The registry lists the components available to the model and their serialized schema.',
        'Component kit',
        registry,
        registry.components.map((c) => c.name).join(' · '),
      );
    const tool = e.frames.find(
      ({ frame }) =>
        frame.kind === 'tool' && field(frame.payload, 'name') === 'readContext',
    );
    const result = field(tool?.frame.payload, 'result');
    if (tool && isRecord(result))
      step(
        e,
        tool,
        'handler',
        'Browser',
        'Returns the saved context',
        'The browser reads the plan and revision for this request.',
        'readContext result',
        result,
        'Revision ' +
          tool.frame.application.revision +
          ' · ' +
          (tool.frame.application.plan ? 'Saved plan' : 'No saved plan'),
      );
    return;
  }
  if (!request) return;
  const input = field(request.frame.payload, 'input');
  if (lesson === 'debugging') {
    step(
      e,
      request,
      'request',
      'Hashbrown',
      'Sends the request',
      'Use the request ID to match the next HTTP response.',
      'Request',
      request.frame.payload,
      String(field(request.frame.payload, 'url') ?? 'Request sent'),
    );
    const response = e.frames.find(({ frame }) => frame.kind === 'response');
    const status = field(response?.frame.payload, 'status');
    if (response && typeof status === 'number')
      step(
        e,
        response,
        'response',
        'Server',
        'Returns HTTP ' + status,
        workbenchDemoDenial(response.frame)
          ? 'The demo server denies this request before model generation.'
          : 'The HTTP response reports the outcome of this request.',
        'HTTP response',
        response.frame.payload,
        'HTTP ' + status,
      );
    return;
  }
  if (lesson === 'request-transformation') {
    step(
      e,
      request,
      'request',
      'Hashbrown',
      'Sends the browser input',
      'The server maps this request to provider options.',
      'Request input',
      input,
      'Browser request',
    );
    let seen = false;
    for (const item of e.frames) {
      const trace = item.frame.transformation;
      if (!trace || !custom(item.frame, lesson)) continue;
      step(
        e,
        item,
        'transform',
        'Server',
        seen ? 'Transforms the next request' : 'Maps provider options',
        'Compare the sanitized options before and after the callback. The trace also records which fields stayed the same.',
        'Provider options',
        trace,
        trace.after.model ?? 'Provider request',
      );
      seen = true;
    }
    return;
  }
  const contract = schema(input);
  if (!contract) return;
  const ui = lesson === 'first-plan' || lesson === 'generative-ui';
  step(
    e,
    request,
    ui ? 'request' : 'schema',
    'Hashbrown',
    ui ? 'Exposes a card schema' : 'Sends the plan schema',
    ui
      ? 'The response schema describes the component and the props the model can supply.'
      : 'The response schema specifies the title string and the array of step strings.',
    'Response schema',
    contract,
    ui ? 'Component schema' : 'title · string   steps · string[]',
  );
}

function planSteps(lesson: WorkbenchLessonId, e: TurnEvidence) {
  planRequest(lesson, e);
  const structured =
    lesson === 'structured-output' ||
    lesson === 'streaming' ||
    lesson === 'schemas';
  const chunks = e.frames.filter(chunk);
  if (structured) {
    const start = chunks.find(({ frame }) => /"title"\s*:/.test(frame.json));
    if (start)
      step(
        e,
        start,
        'response',
        'Model',
        'Streams the plan JSON',
        'The model returns fields that the application will display.',
        'JSON so far',
        start.frame.json,
        'Incoming plan data',
      );
  } else {
    const name = /"(SummaryCard|StepsCard|PlanReading)"\s*:/;
    const selected = chunks.find(({ frame }) => name.test(frame.json));
    const component = selected?.frame.json.match(name)?.[1];
    if (selected && component)
      step(
        e,
        selected,
        component === 'StepsCard' && lesson === 'ui-kits'
          ? 'selectStepsCard'
          : component === 'PlanReading' && lesson === 'ui-chatbot'
            ? 'selectPlanReading'
            : 'component',
        'Model',
        'Selects ' + component,
        'The model names a component from the application’s registry and starts supplying props.',
        'JSON so far',
        selected.frame.json,
        component,
      );
  }
  const parsed = e.frames.filter(
    ({ frame }) => frame.kind === 'parsed' && frame.props?.title,
  );
  const title = parsed[0];
  if (title && !title.frame.props?.steps?.length)
    step(
      e,
      title,
      'partialTitle',
      'Hashbrown',
      lesson === 'streaming' ? 'Streams the title' : 'Parses the title',
      'The title is available before the first step resolves.',
      structured ? 'Partial plan' : 'Partial props',
      title.frame.props,
      title.frame.props?.title ?? 'Title',
    );
  const resolved = parsed.filter(({ frame }) => frame.props?.steps?.length);
  const first = resolved[0];
  if (lesson === 'streaming' && first && first !== resolved.at(-1))
    step(
      e,
      first,
      'firstStep',
      'Hashbrown',
      'Resolves the first step',
      'The array exposes each step when its string is complete.',
      'Partial plan',
      first.frame.props,
      'First step available',
    );
  const last = resolved.at(-1);
  if (last)
    step(
      e,
      last,
      'parse',
      'Hashbrown',
      structured ? 'Parses the plan fields' : 'Parses the component props',
      'The parser exposes the title and each resolved step against the schema.',
      structured ? 'Parsed plan' : 'Component props',
      last.frame.props,
      last.frame.props?.title ?? 'Plan fields',
    );
  if (lesson === 'debugging') {
    const last = e.frames.at(-1);
    if (last?.frame.status === 'error') {
      // A failed continuation must not reuse an earlier response.
      const exchange = e.frames
        .filter(
          ({ frame }) => frame.kind === 'request' || frame.kind === 'response',
        )
        .at(-1);
      const denial = workbenchDemoDenial(exchange?.frame);
      const error = e.frames.find(
        ({ frame }) =>
          frame.kind === 'error' && field(frame.payload, 'message'),
      );
      step(
        e,
        last,
        'error',
        'Hashbrown',
        'Reports the failure',
        denial
          ? workbenchDemoRecovery
          : 'Inspect the failed request before retrying.',
        denial ? 'HTTP 403 · Demo denial' : 'Request error',
        denial ?? error?.frame.payload ?? last.frame.payload,
        denial ? 'HTTP 403 · Demo denial' : 'Request failed',
      );
    }
  }
  const { complete } = e;
  const plan = complete?.frame.props;
  if (!complete || !plan?.title || !plan.steps?.length) return;
  const component = complete.frame.uiComponent;
  const reading = component === 'PlanReading';
  step(
    e,
    complete,
    reading ? 'reading' : component === 'StepsCard' ? 'stepsCard' : 'render',
    'Renderer',
    reading
      ? sameWorkbenchPlan(plan, complete.frame.application.plan)
        ? 'Displays the saved plan'
        : 'Displays the model report'
      : structured
        ? 'Renders the plan data'
        : 'Renders the card',
    structured
      ? e.framework + ' supplies the layout for the parsed fields.'
      : e.framework + ' renders the trusted component with the resolved props.',
    structured ? 'Rendered plan' : 'Rendered props',
    plan,
    reading ? 'Read-only PlanReading' : (component ?? plan.title),
  );
  const accepted = e.frames.find(
    ({ frame, index }) => index > complete.index && frame.kind === 'accept',
  );
  if (accepted && !reading && lesson !== 'first-plan')
    step(
      e,
      accepted,
      'accept',
      'Browser',
      'Saves the accepted plan',
      'The user accepts the proposal and the application advances its revision.',
      'Saved state',
      accepted.frame.application,
      'Saved revision ' + accepted.frame.application.revision,
    );
}

function predictionContext(input: unknown) {
  const user = requestMessages(input).find(
    (message) => message['role'] === 'user',
  );
  if (typeof user?.['content'] !== 'string') return;
  try {
    const context: unknown = JSON.parse(user['content']);
    if (typeof field(context, 'contextId') === 'string') return context;
  } catch {
    return undefined;
  }
}

function predictionSteps(e: TurnEvidence) {
  const request = e.frames.find(({ frame }) => frame.kind === 'request');
  const context = predictionContext(field(request?.frame.payload, 'input'));
  if (request && context)
    step(
      e,
      request,
      'request',
      'Browser',
      'Snapshots the current context',
      'The prompt, accepted actions and application revision travel together under a new context ID.',
      'Prediction context',
      context,
      String(field(context, 'contextId')),
    );
  const parsed = e.frames.find(
    ({ frame }) =>
      frame.kind === 'parsed' && frame.recipe?.kind === 'predictions',
  );
  const recipe = parsed?.frame.recipe;
  if (!parsed || recipe?.kind !== 'predictions') return;
  const proposal = e.frames.find(
    ({ frame }) =>
      frame.kind === 'event' &&
      field(frame.payload, 'type') === 'TEXT_MESSAGE_END' &&
      frame.json,
  );
  if (proposal)
    step(
      e,
      proposal,
      'suggest',
      'Model',
      'Returns suggestions',
      'The response pairs the context ID with proposed actions and their reasons.',
      'Model output',
      proposal.frame.json,
      'Suggestion response',
    );
  const actions =
    recipe.suggestions.map((s) => s.actionId).join(' · ') || 'No suggestions';
  step(
    e,
    parsed,
    'parse',
    'Hashbrown',
    'Reads the suggestion list',
    'The structured result contains a context ID and a list of catalog actions.',
    'Parsed suggestions',
    recipe,
    actions,
  );
  if (!e.complete || e.complete.frame.recipe?.kind !== 'predictions') return;
  step(
    e,
    e.complete,
    'render',
    'Renderer',
    recipe.suggestions.length ? 'Shows the suggestions' : 'Shows an empty list',
    e.framework +
      ' presents the suggestions for review. The application still holds the previous state.',
    'Suggestions',
    recipe.suggestions,
    actions,
  );
  for (const item of e.frames) {
    if (item.index <= e.complete.index) continue;
    const { kind, payload } = item.frame;
    if (kind === 'dismiss')
      step(
        e,
        item,
        'dismiss',
        'Browser',
        'Hides a suggestion',
        'Dismissing a suggestion changes its visibility and leaves the plan revision unchanged.',
        'Dismissal',
        payload,
        'Hidden · ' + field(payload, 'dismissed'),
      );
    if (kind === 'choose')
      step(
        e,
        item,
        'choose',
        'Browser',
        'Accepts the action',
        'The application includes the accepted action in future context snapshots.',
        'Accepted action',
        payload,
        'Accepted · ' + field(payload, 'actionId'),
      );
  }
}

function decisionSteps(lesson: WorkbenchLessonId, e: TurnEvidence) {
  const view = lesson === 'ui-selection';
  const request = e.frames.find(({ frame }) => frame.kind === 'request');
  const input = field(request?.frame.payload, 'input');
  const questions = field(input, 'questions');
  if (request && questions)
    step(
      e,
      request,
      'request',
      'Hashbrown',
      view ? 'Offers the available views' : 'Defines the next actions',
      'The application supplies a fixed set of choices with descriptions.',
      'Decision questions',
      questions,
      view ? 'View candidates' : 'Action candidates',
    );
  const answer = e.frames.find(
    ({ frame }) =>
      frame.kind === 'event' &&
      field(frame.payload, 'kind') === 'hashbrown.decision',
  );
  if (answer)
    step(
      e,
      answer,
      'decision',
      'Model',
      'Returns a scored choice',
      'The decision arrives as a single value with confidence metadata.',
      'Decision response',
      answer.frame.payload,
      'Choice and confidence',
    );
  const parsed = e.frames.find(({ frame }) =>
    view
      ? frame.kind === 'parsed' && frame.recipe?.kind === 'selection'
      : frame.kind === 'decision' && frame.decision,
  );
  const selection =
    parsed?.frame.recipe?.kind === 'selection'
      ? parsed.frame.recipe
      : undefined;
  const result = selection ?? parsed?.frame.decision;
  if (parsed && result) {
    const candidate =
      selection?.selected[0] ?? parsed.frame.decision?.nextAction;
    const summary =
      (candidate ?? 'No selection') +
      ' · ' +
      Math.round(result.confidence * 100) +
      '% confidence';
    step(
      e,
      parsed,
      'parse',
      'Hashbrown',
      view ? 'Resolves the view candidate' : 'Reads the next action',
      view
        ? 'The selection result can be empty when no view qualifies.'
        : 'The SDK exposes the proposed next action and its confidence together.',
      view ? 'View selection' : 'Next action',
      result,
      summary,
    );
    if (e.complete)
      step(
        e,
        e.complete,
        'render',
        'Renderer',
        candidate ? 'Shows the suggestion' : 'Keeps manual control',
        e.framework +
          ' displays the result. The user decides whether to change the application.',
        view ? 'View suggestion' : 'Action suggestion',
        result,
        summary,
      );
  }
  for (const item of e.frames) {
    const { kind, payload, application } = item.frame;
    if (kind !== 'choose') continue;
    const manual = view && field(payload, 'manual') === true;
    if (!manual && (!e.complete || item.index <= e.complete.index)) continue;
    step(
      e,
      item,
      manual ? 'manual' : 'choose',
      'Browser',
      manual
        ? 'Switches views manually'
        : view
          ? 'Applies the suggested view'
          : 'Applies the next action',
      manual
        ? 'The user directly selects a view from the application.'
        : 'The user accepts the suggestion and updates the application state.',
      view ? 'View choice' : 'Application state',
      payload,
      (view ? application.selectedView : application.nextAction) +
        ' · Revision ' +
        application.revision,
    );
  }
}

/** Build steps from the selected turn’s original UI, text, structured and decision observations. */
export function coreSteps(
  lesson: WorkbenchLessonId,
  evidence: TurnEvidence,
): void {
  switch (lesson) {
    case 'conversation':
    case 'system-instructions':
      return textSteps(lesson, evidence);
    case 'predictions':
      return predictionSteps(evidence);
    case 'decisions':
    case 'ui-selection':
      return decisionSteps(lesson, evidence);
    case 'first-plan':
    case 'generative-ui':
    case 'structured-output':
    case 'streaming':
    case 'schemas':
    case 'request-transformation':
    case 'debugging':
    case 'ui-kits':
    case 'ui-chatbot':
      return planSteps(lesson, evidence);
  }
}
