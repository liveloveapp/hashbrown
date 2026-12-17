import { isRecord } from './workbench-capture';
import type { WorkbenchLessonId } from './workbench-lessons';
import type {
  StepDetail,
  TurnEvidence,
  TurnFrame,
} from './workbench-result-steps';
import type { SourceFocus } from './workbench-source-focus';

type Show = (
  focus: SourceFocus,
  actor: string,
  title: string,
  explanation: string,
  label: string,
  data: unknown,
  summary?: string,
  language?: StepDetail['language'],
) => void;

function messageCount(messages: readonly unknown[]) {
  return messages.length + (messages.length === 1 ? ' message' : ' messages');
}

/** Reads only the relevant request fields. Production resume metadata contains opaque grants. */
function requestStep(item: TurnFrame, lesson: WorkbenchLessonId, show: Show) {
  const { payload } = item.frame;
  if (!isRecord(payload) || !isRecord(payload.input)) return;
  const { runId, messages, state, resume } = payload.input;
  if (Array.isArray(resume)) {
    const answers = resume
      .filter(isRecord)
      .map(({ interruptId, status, payload }) => ({
        interruptId,
        status,
        payload,
      }));
    show(
      'resume',
      'Hashbrown',
      'Sends the answers',
      'Hashbrown ties each answer to its interrupt and continues the same turn.',
      'Resume request',
      { runId, resume: answers },
      answers
        .map(({ payload, status }) => {
          if (isRecord(payload) && typeof payload.approved === 'boolean')
            return payload.approved ? 'Approved' : 'Declined';
          return typeof payload === 'string' ? payload : status;
        })
        .join(' · '),
    );
    return;
  }
  if (!Array.isArray(messages) || lesson === 'production-recovery') return;
  if (lesson === 'local-models' && payload.url === 'native:chrome') {
    show(
      'request',
      'Hashbrown',
      'Calls Chrome on device',
      'Hashbrown passes the conversation to the native Chrome model.',
      'Native request',
      { url: payload.url, messages },
      payload.url,
    );
  } else if (
    lesson === 'shared-state' ||
    lesson === 'activities' ||
    lesson === 'interrupts'
  ) {
    show(
      'request',
      'Hashbrown',
      'Sends the shared state',
      'The agent receives the current state alongside the conversation.',
      'Run context',
      { runId, state, messages },
      messageCount(messages),
    );
  } else {
    const last: unknown = messages.at(-1);
    const tool = isRecord(last) && last.role === 'tool';
    show(
      tool && lesson === 'natural-forms' ? 'continuation' : 'request',
      'Hashbrown',
      tool ? 'Sends the tool result' : 'Sends the conversation',
      tool
        ? 'The model can now use the current application plan.'
        : 'The request includes the prompt and the messages in SDK history.',
      'Request messages',
      { messages },
      messageCount(messages),
    );
  }
}

function historyStep(
  item: TurnFrame,
  previous: TurnFrame | undefined,
  show: Show,
) {
  const { history, payload, kind } = item.frame;
  if (!history) return;
  const { app, sdk } = history;
  const { messages } = sdk;
  const replacement = previous?.frame.history?.replacement;
  // A setter can leave the SDK busy. Wait for its observed replacement to settle.
  if (kind === 'history' && replacement && !history.replacement && !sdk.error) {
    const clear = replacement === 'clear';
    const load = replacement === 'load';
    show(
      clear ? 'state' : 'restore',
      'Hashbrown',
      clear
        ? 'Clears SDK history'
        : load
          ? 'Loads ' + app.selectedSlot
          : 'Restores the conversation',
      clear
        ? 'The application keeps its own copy while the chat is empty.'
        : 'The SDK replaces its messages with the application’s text copy.',
      'SDK history',
      { messages },
      messageCount(messages),
    );
    return;
  }
  if (kind !== 'history-app' || !isRecord(payload)) return;
  const { saved, selectedSlot, retained } = app;
  if (app.error) {
    show(
      'error',
      'Browser',
      'History operation failed',
      app.error,
      'Operation',
      { action: payload.action, error: app.error },
      app.error,
    );
  } else if (payload.action === 'keep' && retained) {
    show(
      'save',
      'Browser',
      'Keeps a text copy',
      'The app retains the roles and text separately from the SDK message IDs.',
      'Retained text',
      retained,
      messageCount(retained.messages),
    );
  } else if (payload.action === 'select-slot') {
    show(
      'choose',
      'Browser',
      'Selects ' + selectedSlot,
      'Selecting a storage slot leaves SDK messages unchanged.',
      'Selected slot',
      { selectedSlot, saved, messages },
      messageCount(messages) + ' in chat',
    );
  } else if (
    payload.action === 'save' &&
    saved.status === 'valid' &&
    saved.document
  ) {
    show(
      'save',
      'Browser',
      'Saves ' + selectedSlot,
      'An explicit save writes the current conversation to browser storage.',
      'Storage write',
      { selectedSlot, document: saved.document },
      messageCount(saved.document.messages),
    );
  } else if (payload.action === 'clear-slot' && saved.status === 'empty') {
    show(
      'save',
      'Browser',
      'Clears ' + selectedSlot,
      'Removing the saved copy leaves the open chat intact.',
      'Storage slot',
      { selectedSlot, saved },
      'Empty slot',
    );
  } else if (
    payload.action === 'read-before-load' &&
    saved.status !== 'valid'
  ) {
    show(
      'restore',
      'Browser',
      'Checks ' + selectedSlot,
      'The selected slot has no valid text to load.',
      'Storage read',
      saved,
      saved.status,
    );
  }
}

function agentStep(item: TurnFrame, show: Show) {
  const { kind, payload, history, messages } = item.frame;
  const trace = history?.agent;
  if (!trace) return;
  const { value, meta, handler, fallback } = trace;
  if (
    kind === 'event' &&
    isRecord(payload) &&
    payload.name === 'workbench.agent-decision'
  ) {
    const confidence = meta?.route.confidence;
    const route = value?.route;
    const summary = [
      route,
      confidence === undefined ? null : Math.round(confidence * 100) + '%',
      fallback,
    ]
      .filter(Boolean)
      .join(' · ');
    show(
      'decision',
      route ? 'Model' : 'Server',
      route ? 'Proposes ' + route : 'No usable route',
      fallback
        ? fallback === 'low-confidence'
          ? 'Confidence falls below the routing threshold, so the server selects ' +
            handler +
            '.'
          : 'The server falls back to ' + handler + '.'
        : 'The server selects the matching read-only handler.',
      'Routing decision',
      trace,
      summary,
    );
  } else if (
    kind === 'event' &&
    isRecord(payload) &&
    payload.type === 'TEXT_MESSAGE_CONTENT' &&
    typeof payload.delta === 'string'
  ) {
    show(
      'handler',
      'Server',
      'Replies via ' + handler,
      'The application handler supplies the reply text for the selected route.',
      'Handler reply',
      { handler, reply: payload.delta },
      handler + ' handler',
    );
  } else if (kind === 'complete' && messages.at(-1)?.role === 'assistant') {
    showReply(item, show, 'The app displays the handler’s reply.');
  }
}

function showReply(item: TurnFrame, show: Show, explanation: string) {
  const message = item.frame.messages.at(-1);
  if (message?.role === 'assistant' && message.content)
    show(
      'render',
      'Renderer',
      'Shows the reply',
      explanation,
      'Reply',
      message.content,
      undefined,
      'text',
    );
}

function authoringStep(
  item: TurnFrame,
  previous: TurnFrame | undefined,
  forms: boolean,
  show: Show,
) {
  const { frame } = item;
  const { history, kind, payload, application } = frame;
  if (
    forms &&
    kind === 'tool' &&
    isRecord(payload) &&
    payload.name === 'readContext' &&
    isRecord(payload.result)
  ) {
    show(
      'handler',
      'Browser',
      'Reads the applied plan',
      'readContext returns the current revision before the model proposes a draft.',
      'Tool result',
      payload.result,
      'Revision ' + payload.result.revision,
    );
    return;
  }
  const draft = history?.authoring;
  if (!draft || draft.origin.turn !== frame.turn || draft.source === 'idle')
    return;
  const { json, parser, source, document, reviewed } = draft;
  const before = previous?.frame.history?.authoring;
  if (kind === 'history-app' && isRecord(payload)) {
    if (payload.action === 'review-authoring' && reviewed)
      show(
        'review',
        'Browser',
        'Opens a review copy',
        'The form starts with a copy of the validated fields. The applied plan is unchanged.',
        'Review draft',
        reviewed,
        reviewed.title,
      );
    if (payload.action === 'edit-authoring' && reviewed)
      show(
        'edit',
        'Browser',
        'Edits a field',
        'The edit changes only the review copy.',
        'Edited draft',
        { field: payload.field, reviewed },
        payload.field === 'title'
          ? 'Title'
          : payload.field === 'step-0'
            ? 'First step'
            : 'Second step',
      );
    if (payload.action === 'invalid-authoring')
      show(
        'edit',
        'Browser',
        'Keeps the draft open',
        'The reviewed values failed validation. The application keeps the previous plan.',
        'Invalid draft',
        reviewed,
        draft.error ?? undefined,
      );
    if (payload.action === 'apply-authoring' && draft.applied)
      show(
        'accept',
        'Browser',
        'Applies the reviewed plan',
        'An explicit apply commits the edited fields and advances the application revision.',
        'Application',
        application,
        'Revision ' + application.revision,
      );
    return;
  }
  if (kind === 'complete' && !forms) {
    show(
      'render',
      'Hashbrown',
      'Finishes the source',
      'The SDK reports the end of the response. The app checks the original JSON separately.',
      'Source completion',
      payload,
      'Stream ended',
    );
    return;
  }
  if (kind !== 'history') return;
  if (source === 'complete' && before?.source !== 'complete') {
    show(
      forms ? 'parse' : 'validate',
      'Browser',
      document
        ? forms
          ? 'Checks the draft'
          : 'Validates the document'
        : 'Rejects the document',
      document
        ? 'The complete JSON contains a title and two valid steps.'
        : 'The application could not validate the complete source.',
      'Document check',
      { source, document, error: draft.error },
      document?.title ?? draft.error ?? 'Invalid document',
    );
  } else if (!forms && json && !before?.json) {
    show(
      'response',
      'Model',
      'Streams raw JSON',
      'The parser receives the assistant’s text as it arrives.',
      'Raw JSON',
      json,
      json,
      'text',
    );
  } else if (!forms && parser.error && !before?.parser.error) {
    show(
      'parse',
      'Hashbrown',
      'Reports a parse error',
      'The parser could not resolve the incoming JSON.',
      'Parser',
      parser,
      parser.error,
    );
  } else if (!forms && parser.complete && !before?.parser.complete) {
    show(
      'parse',
      'Hashbrown',
      'Completes the parsed value',
      'The parser has a complete value. The source can still be streaming.',
      'Parser',
      parser,
      'Parser complete',
    );
  } else if (
    !forms &&
    parser.value != null &&
    before?.parser.value == null &&
    !parser.complete
  ) {
    show(
      'parse',
      'Hashbrown',
      'Resolves partial fields',
      'Hashbrown exposes the fields available so far.',
      'Parser',
      parser,
      'Partial value',
    );
  }
}

function workflowStep(
  item: TurnFrame,
  previous: TurnFrame | undefined,
  lesson: WorkbenchLessonId,
  runId: unknown,
  show: Show,
) {
  const { kind, workflow, payload } = item.frame;
  const before = previous?.frame.workflow;
  if (
    lesson === 'shared-state' &&
    kind === 'workflow' &&
    workflow?.state &&
    before?.state
  ) {
    const state = workflow.state;
    if (state.status !== before.state.status) {
      const ready = state.status === 'ready';
      show(
        ready ? 'ready' : 'draft',
        'Server',
        ready ? 'Marks the reply ready' : 'Starts a draft',
        ready
          ? 'The agent updates shared state after the reply streams.'
          : 'The agent sends a state snapshot as it starts the reply.',
        'Shared state',
        state,
        state.status,
      );
    } else if (state.planTitle !== before.state.planTitle) {
      show(
        'edit',
        'Browser',
        'Replaces the title',
        'The app replaces the SDK state locally before sending the next request.',
        'Shared state',
        state,
        state.planTitle,
      );
    }
  }
  if (
    lesson === 'activities' &&
    kind === 'workflow' &&
    typeof runId === 'string'
  ) {
    const activity = workflow?.activities.at(-1);
    const last = before?.activities.at(-1);
    if (
      !activity ||
      activity.activityType !== 'plan-progress' ||
      (activity.links ?? activity.hashbrownLinks)?.runId !== runId ||
      !isRecord(activity.content)
    )
      return;
    const { stage, label } = activity.content;
    if (
      last?.id === activity.id &&
      isRecord(last.content) &&
      last.content.stage === stage
    )
      return;
    if (stage !== 'context-checked' && stage !== 'reply-complete') return;
    const checked = stage === 'context-checked';
    show(
      checked ? 'progress' : 'ready',
      'Server',
      checked ? 'Checks plan context' : 'Completes the reply',
      checked
        ? 'The agent links a progress activity to this run.'
        : 'The agent updates the same activity. The plan steps remain unexecuted.',
      'Run activity',
      activity,
      String(label),
    );
  }
  const batch = workflow?.pendingInterrupts;
  if (kind === 'pause' && batch) {
    const interrupts = batch.interrupts.map(
      ({ id, reason, message, toolCallId, responseSchema }) => ({
        id,
        reason,
        message,
        toolCallId,
        responseSchema,
      }),
    );
    show(
      'approve',
      'Hashbrown',
      'Waits for approval',
      'All interrupts in the pending batch need an answer before the run can continue.',
      'Pending batch',
      { id: batch.id, interrupts },
      interrupts.length === 1
        ? '1 pending decision'
        : interrupts.length + ' pending decisions',
    );
  } else if (
    kind === 'form' &&
    isRecord(payload) &&
    payload.type === 'approval-draft' &&
    isRecord(payload.answers) &&
    batch &&
    payload.batchId === batch.id
  ) {
    const count = Object.values(payload.answers).filter(Boolean).length;
    show(
      'edit',
      'Browser',
      'Answers ' + count + ' of ' + batch.interrupts.length,
      'Answers stay in the browser until the form is submitted.',
      'Draft answers',
      payload,
      Object.values(payload.answers).filter(Boolean).join(' · '),
    );
  } else if (
    kind === 'resume' &&
    isRecord(payload) &&
    payload.intent === true
  ) {
    show(
      'resume',
      'Browser',
      'Requests a resume',
      'The app asks the SDK to resume the pending batch on the existing turn.',
      'Resume intent',
      payload,
      'Same turn',
    );
  }
}

function runtimeStep(
  item: TurnFrame,
  previous: TurnFrame | undefined,
  show: Show,
) {
  const { kind, javascript: run } = item.frame;
  if (!run) return;
  if (kind === 'javascript' && run.status === 'running') {
    const last = previous?.frame.javascript;
    const call = run.calls.at(-1);
    if (call && run.calls.length > (last?.calls.length ?? 0)) {
      show(
        call.error ? 'validate' : 'handler',
        'Browser',
        call.error ? 'Rejects readPlan()' : 'Returns the plan',
        call.error
          ? 'The host checks the requested revision before exposing plan data.'
          : 'The browser returns a read-only snapshot for the requested revision.',
        'Host call',
        call,
        call.error ?? 'Revision ' + call.result?.revision,
      );
    } else if (run.runId !== last?.runId) {
      show(
        'execute',
        'QuickJS',
        'Runs the script',
        'QuickJS evaluates the code locally with readPlan exposed by the host.',
        'Script',
        run.code,
        undefined,
        'text',
      );
    }
  } else if (kind === 'error' && run.status === 'error') {
    const error = isRecord(run.outcome) ? run.outcome.error : null;
    show(
      'error',
      'QuickJS',
      'Script failed',
      'The runtime reports the exception from this evaluation.',
      'Runtime error',
      run.outcome,
      isRecord(error) ? String(error.message) : undefined,
    );
  } else if (kind === 'complete' && run.status === 'complete') {
    show(
      'render',
      'Renderer',
      'Displays the result',
      'The app renders the return value from this QuickJS evaluation.',
      'Script outcome',
      run.outcome,
    );
  } else if (kind === 'cancel') {
    show(
      'cancel',
      'QuickJS',
      'Script stopped',
      'This evaluation was cancelled.',
      'Evaluation',
      run,
    );
  }
}

function localStep(
  item: TurnFrame,
  previous: TurnFrame | undefined,
  show: Show,
) {
  const { kind, localModel, props, application } = item.frame;
  if (kind === 'local-model' && localModel) {
    const { state, operationId, issue } = localModel;
    if (
      state === 'preparing' &&
      previous?.frame.localModel?.operationId === operationId
    )
      return;
    const title = {
      preparing: 'Prepares Chrome',
      ready: 'Local model ready',
      idle: 'Model idle',
      error: 'Preparation failed',
      cancelled: 'Preparation stopped',
    }[state];
    show(
      'prepare',
      'Browser',
      title,
      'Preparing the local model is separate from generating a reply.',
      'Model preparation',
      localModel,
      issue ?? state,
    );
  } else if (
    kind === 'parsed' &&
    props?.title &&
    !previous?.frame.props?.title
  ) {
    show(
      'parse',
      'Hashbrown',
      'Parses the title',
      'Hashbrown exposes the fields received from the local model so far.',
      'Parsed fields',
      props,
      props.title,
    );
  } else if (kind === 'complete' && props?.title && props.steps?.length) {
    show(
      'render',
      'Renderer',
      'Shows a proposal',
      'The plan is available for review. Acceptance is a separate application action.',
      'Proposed plan',
      props,
      props.title,
    );
  } else if (kind === 'accept' && application.plan) {
    show(
      'accept',
      'Browser',
      'Accepts the plan',
      'The app commits the proposal for the next request.',
      'Application',
      application,
      'Revision ' + application.revision,
    );
  }
}

function serverStep(item: TurnFrame, show: Show) {
  const { kind, history, payload } = item.frame;
  const server = history?.app.server;
  if (kind !== 'history-app' || !server || !isRecord(payload)) return;
  const { action } = payload;
  const { snapshot, operations } = server;
  if ((action === 'loaded-server' || action === 'saved-server') && snapshot) {
    const save = action === 'saved-server';
    show(
      save ? 'save' : 'restore',
      'Browser',
      save ? 'Saves the thread' : 'Loads the thread',
      save
        ? 'The browser adopts the version returned by the server.'
        : 'An explicit load replaces SDK messages with the server’s text snapshot.',
      'Thread snapshot',
      snapshot,
      'Version ' + snapshot.version + ' · ' + messageCount(snapshot.messages),
    );
    return;
  }
  const operation = operations.at(-1);
  if (!operation || action !== operation.action) return;
  const { status } = operation;
  const summary = operation.method + ' · ' + status;
  if (action === 'unauthenticated-denial' && status === 401) {
    show(
      'policy',
      'Server',
      'Rejects anonymous chat',
      'The endpoint requires a session before it will start a run.',
      'HTTP response',
      operation,
      summary,
    );
  } else if (action === 'foreign-owner-denial' && status === 404) {
    show(
      'owner',
      'Server',
      'Hides another owner’s thread',
      'The server returns 404 without exposing the other owner’s conversation.',
      'HTTP response',
      operation,
      summary,
    );
  } else if (action === 'chat' && status === 200) {
    show(
      'allow',
      'Server',
      'Allows the chat',
      'The server accepts this request for the signed-in owner.',
      'HTTP response',
      operation,
      summary,
    );
  } else if (action === 'competing-client-save' && status === 200) {
    show(
      'compete',
      'Server',
      'Accepts a competing save',
      'Another client writes to the thread. This chat still holds its previous version.',
      'Competing write',
      operation,
      summary,
    );
  } else if (action === 'save-server' && status === 409) {
    show(
      'conflict',
      'Server',
      'Rejects the stale version',
      'The server refuses to overwrite newer text. The unsaved messages stay in the open chat.',
      'Version conflict',
      {
        ...operation,
        expectedVersion: server.version,
        messages: history.sdk.messages,
      },
      summary,
    );
  } else if (status >= 400) {
    show(
      'error',
      'Server',
      'Request failed',
      'The server returned an error for this operation.',
      'HTTP response',
      operation,
      summary,
    );
  }
}

function productionStep(item: TurnFrame, show: Show) {
  const { kind, production, payload } = item.frame;
  if (
    kind === 'event' &&
    isRecord(payload) &&
    payload.type === 'TOOL_CALL_RESULT'
  ) {
    show(
      'handler',
      'Server',
      'Returns the tool result',
      'The server reports the tool outcome. The app reads its stored revision separately.',
      'Tool result',
      { toolCallId: payload.toolCallId, content: payload.content },
      String(payload.content),
    );
  }
  if (kind !== 'production' || !production || production.busy) return;
  const { application, disposition, operation, error, threadId } = production;
  if (error) {
    show(
      'error',
      'Server',
      'Recovery failed',
      'The recovery operation returned an error.',
      'Recovery error',
      { threadId, error },
      error,
    );
  } else if (application && operation.startsWith('Recovery read:')) {
    show(
      'restore',
      'Server',
      'Reads recovery state',
      'The server returns the thread’s disposition and its separate application state.',
      'Recovery',
      { threadId, disposition, application },
      disposition + ' · revision ' + application.revision,
    );
  } else if (
    application &&
    operation.startsWith('Application receipt observed')
  ) {
    show(
      'accept',
      'Server',
      'Reads the application receipt',
      'The persisted revision and plan come from a separate read that leaves SDK history unchanged.',
      'Application receipt',
      application,
      'Revision ' + application.revision,
    );
  }
}

/** Explain only observed transitions on the selected turn, preserving setup and same-turn resumes. */
export function advancedSteps(
  lesson: WorkbenchLessonId,
  { frames, framework, add }: TurnEvidence,
): void {
  let runId: unknown;
  for (const [index, item] of frames.entries()) {
    const previous = frames[index - 1];
    const { kind, payload } = item.frame;
    const show: Show = (
      focus,
      actor,
      title,
      explanation,
      label,
      data,
      summary,
      language = 'json',
    ) =>
      add(item, focus, actor, title, explanation, undefined, {
        label,
        data,
        summary,
        language,
      });
    if (lesson === 'javascript-runtime') {
      runtimeStep(item, previous, show);
      continue;
    }
    if (kind === 'request') {
      if (isRecord(payload) && isRecord(payload.input))
        runId = payload.input.runId;
      requestStep(item, lesson, show);
      continue;
    }
    switch (lesson) {
      case 'agent-decisions':
        agentStep(item, show);
        continue;
      case 'json-parser':
      case 'natural-forms': {
        // Live edits arrive on each keystroke. Keep the last value per field.
        const next = frames[index + 1]?.frame;
        if (
          kind === 'history-app' &&
          isRecord(payload) &&
          payload.action === 'edit-authoring' &&
          next?.kind === 'history-app' &&
          isRecord(next.payload) &&
          next.payload.action === 'edit-authoring' &&
          next.payload.field === payload.field
        )
          continue;
        authoringStep(item, previous, lesson === 'natural-forms', show);
        continue;
      }
      case 'local-models':
        localStep(item, previous, show);
        continue;
      case 'message-history':
      case 'save-text-conversations':
        historyStep(item, previous, show);
        break;
      case 'server-threads':
      case 'public-endpoint':
        serverStep(item, show);
        break;
      case 'production-recovery':
        productionStep(item, show);
        workflowStep(item, previous, lesson, runId, show);
        continue;
      case 'shared-state':
      case 'activities':
      case 'interrupts':
        workflowStep(item, previous, lesson, runId, show);
        break;
      default:
        continue;
    }
    if (kind === 'complete' && item.frame.status === 'complete')
      showReply(
        item,
        show,
        framework + ' displays the model’s reply in the conversation.',
      );
  }
}
