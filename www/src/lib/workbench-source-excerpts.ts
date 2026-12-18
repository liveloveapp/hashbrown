import { schemaInteropExcerpts } from './schema-interop-excerpts';
import { conversationRecoveryExcerpts } from './conversation-recovery-excerpts';
import { exposeMarkdownExcerpts } from './expose-markdown-excerpts';
import { sourcesAttributionExcerpts } from './sources-attribution-excerpts';
import { providerCodeExecutionExcerpts } from './provider-code-execution-excerpts';
import type {
  SourceFocus,
  SourceRanges,
} from '../../examples/quickstart/runtime/workbench-source-focus';
import type { WorkbenchLessonId } from '../components/workbench/workbench-lessons';

type Location = NonNullable<SourceRanges[SourceFocus]> & { path: string };
/** Map teaching steps to source highlights. */
export type Points = Partial<Record<SourceFocus, Location>>;

// Resolve context and emphasis independently. Both move with the code, and
// missing, oversized, or out-of-context highlights fail the source build.
function sections(path: string, source: string) {
  const lines = source.split('\n');
  const block = (from: string, through: string, start = 0) => {
    const first = lines.findIndex(
      (line, i) => i >= start && line.includes(from),
    );
    const last = lines.findIndex(
      (line, i) =>
        i >= first &&
        (through.startsWith('}')
          ? line.trim() === through
          : line.includes(through)),
    );
    if (first < 0 || last < 0 || last - first > 22)
      throw new Error(
        'Missing source range in ' +
          path +
          ' from ' +
          from +
          ' through ' +
          through,
      );
    return { start: first + 1, end: last + 1 };
  };
  return (
    title: string,
    from: string,
    through = from,
    focus?: string,
    end = focus,
  ): Location => {
    const excerpt = { title, ...block(from, through) };
    const active =
      focus && end ? block(focus, end, excerpt.start - 1) : excerpt;
    if (active.end > excerpt.end)
      throw new Error('Highlight outside excerpt in ' + path + ' for ' + focus);
    return { path, start: active.start, end: active.end, excerpt };
  };
}

/** Select a bounded excerpt and highlight within a registered file. */
export type Section = ReturnType<typeof sections>;
/** Look up a source file registered to the current lesson. */
export type File = (name: string) => Section;

/** Resolve lesson actions against real code and keep each highlight local to its file. */
export function workbenchExcerpts(
  lesson: WorkbenchLessonId,
  paths: readonly string[],
  read: (path: string) => string,
) {
  const cache = new Map<string, Section>();
  const file: File = (path) => {
    if (!paths.includes(path))
      throw new Error(lesson + ' source file not registered: ' + path);
    const cached = cache.get(path);
    if (cached) return cached;
    const section = sections(path, read(path));
    cache.set(path, section);
    return section;
  };
  const sdk = file(paths[0]);
  const react = paths[0].endsWith('.tsx');
  const points = lessonPoints(lesson, sdk, react, file, paths);
  const ranges = new Map<string, SourceRanges>();
  for (const [focus, { path, ...range }] of Object.entries(points)) {
    ranges.set(path, { ...ranges.get(path), [focus]: range });
  }
  return ranges;
}

function lessonPoints(
  lesson: WorkbenchLessonId,
  sdk: Section,
  react: boolean,
  file: File,
  paths: readonly string[],
): Points {
  const chat = () => ({
    prompt: sdk('Send the message', 'store.send('),
    request: sdk(
      'Send the request',
      'store.send(',
      'sendMessage(',
      'sendMessage(',
    ),
    cancel: sdk(
      'Stop the run',
      'stopWorkbench(',
      react ? 'stopWorkbench(' : '});',
      'stopWorkbench(',
      react ? 'stopWorkbench(' : 'this.chat.stop()',
    ),
  });
  const error = () => sdk('Handle a failed run', "settle('error')");
  const parsed = (field: 'content' | 'preview' = 'content') =>
    sdk(
      field === 'preview'
        ? 'Read the streaming preview'
        : 'Read partial content',
      `const serialized = JSON.stringify(message.${field})`,
      `store.parsed(message.${field})`,
      `store.parsed(message.${field})`,
    );
  const card = () =>
    sdk(
      'Render the plan',
      react
        ? '<PlanCard title={props.title'
        : '<app-plan-card [title]="title()"',
    );
  const accept = () =>
    sdk(
      'Apply the reviewed plan',
      react ? 'store.accept(props)' : 'store.accept(proposal)',
    );
  const decision = () => ({
    prompt: sdk('Send the prompt', 'store.send(prompt)'),
    error: error(),
    cancel: sdk('Cancel the request', "store.settle('cancelled')"),
  });

  switch (lesson) {
    case 'custom-schema': {
      const runtime = file('runtime/workbench-custom-schema.ts');
      const run = file('runtime/workbench-scripted-run.ts');
      return {
        prompt: run('Start the pickup checks', 'store.send('),
        schema: runtime(
          'Describe a pickup',
          'export const pickup',
          '  validate(',
          'schema: s.streaming.object',
          'end: s.dateTime',
        ),
        parse: runtime(
          'Read a partial instruction',
          'const stream = push',
          'const preview = s.fromJsonAst',
        ),
        transform: runtime(
          'Read the transformed date',
          'const parsed = await',
          'const utc = parsed.value',
        ),
        validate: runtime(
          'Compare the dates',
          'validate({ start',
          'message:',
          'if (end <= start)',
          'path:',
        ),
        render: sdk(
          'Show the issue beside the retry',
          '9 to 9 a.m.',
          react ? 'result.issue' : 'window.issue',
        ),
        cancel: run(
          'Stop the check',
          'const stop =',
          "store.settle('cancelled')",
        ),
        error: run(
          'Handle a failed check',
          '} catch {',
          "store.settle('error')",
        ),
      };
    }
    case 'schema-interop':
      return schemaInteropExcerpts(sdk, react, file);
    case 'conversation-recovery':
      return conversationRecoveryExcerpts(sdk, react, file);
    case 'expose-markdown':
      return exposeMarkdownExcerpts(sdk, react, file);
    case 'sources-attribution':
      return sourcesAttributionExcerpts(sdk, react, file);
    case 'provider-code-execution':
      return providerCodeExecutionExcerpts(sdk, react, file);

    case 'tool-grouping': {
      const transport = file('runtime/workbench-release.ts');
      const renderRows = file(
        react ? 'react/src/OrderRows.tsx' : 'angular/src/app/order-rows.ts',
      );
      return {
        ...chat(),
        error: error(),
        call: transport(
          'Receive an order result',
          'type: EventType.TOOL_CALL_RESULT',
          'content: JSON.stringify(step.error',
        ),
        handler: transport(
          'Group consecutive successes',
          'const grouped = groupServerToolCalls',
          'const members =',
          'const grouped = groupServerToolCalls',
          'labels:',
        ),
        response: transport(
          'Attach the error to one call',
          'const failed = orderId',
          'Order service timed out',
          'Order service timed out',
        ),
        render: renderRows(
          'Keep errors visible',
          '<article',
          '</article>',
          react ? '{row.error &&' : '@if (row.error)',
        ),
      };
    }
    case 'subagents':
    case 'http-retries': {
      const transport = file('runtime/workbench-release.ts');
      const common = { ...chat(), error: error() };
      if (lesson === 'subagents')
        return {
          ...common,
          request: transport(
            'Start two calls to Returns',
            'const windowId = runId',
            'subagentRunId: receiptId',
            'type: EventType.SUBAGENT_STARTED',
            'subagentRunId: receiptId',
          ),
          progress: sdk(
            'Read active subagents',
            'observeRelease(',
            ');',
            'chat.subagents',
          ),
          handler: transport(
            'Match each reply to its invocation',
            'const reply = messages.find(',
            ')?.content;',
            'message.subagentRunId',
          ),
          ready: transport(
            'Finish each invocation',
            '...reply(receiptId',
            'EventType.SUBAGENT_FINISHED, subagentRunId: windowId',
            'EventType.SUBAGENT_FINISHED, subagentRunId: windowId',
          ),
          render: sdk(
            'Key the rows by invocation ID',
            react ? 'result.runs.map' : '@for (run of result.runs',
            '</article>',
            'run.subagentRunId',
            '</p>',
          ),
        };
      return {
        ...common,
        request: sdk(
          'Connect the transport',
          react
            ? 'const chat = useChat({'
            : 'private readonly chat = chatResource({',
          '});',
          react ? 'transport,' : 'transport: this.transport',
        ),
        response: transport(
          'Simulate a rate limit',
          'fetchImpl: async',
          'Retry-After',
          'status: 429',
          'Retry-After',
        ),
        policy: transport(
          'Bound the retry',
          'const transport = new HttpTransport',
          'shouldRetry:',
          'maxRetries:',
          'shouldRetry:',
        ),
        ready: transport(
          'Start the accepted stream',
          'onResponse(200)',
          'type: EventType.RUN_STARTED',
        ),
        render: sdk(
          'Render the attempts and reply',
          '<dl>',
          '</p>',
          'result.reply',
          '</p>',
        ),
      };
    }
    case 'tools':
    case 'prose': {
      const section =
        (title: string, from: string, through: string) =>
        (start: string, end = start) =>
          sdk(title, from, through, start, end);
      const common = {
        ...chat(),
        error: sdk(
          'Handle a failed run',
          "settle('error')",
          'return;',
          "settle('error')",
        ),
      };
      if (lesson === 'tools') {
        const tool = section(
          'Read browser state',
          react ? 'const readContext = useTool(' : 'createTool({',
          react ? '});' : '}),',
        );
        const component = section(
          'Expose a component',
          'exposeComponent(SummaryCard',
          '}),',
        );
        const render = react
          ? '<PlanCard title={props.title'
          : '<app-plan-card [title]="title()"';
        return {
          ...common,
          prompt: tool("name: 'readContext'", 'state.'),
          call: tool("name: 'readContext'", 'state.'),
          handler: tool('handler: async', 'return result'),
          continuation: section(
            'Connect the tool',
            react
              ? 'const chat = useUiChat('
              : 'transport: createWorkbenchTransport',
            react ? '});' : "name: 'readContext'",
          )(
            react ? 'tools: lesson' : 'transport: createWorkbenchTransport',
            react ? 'transport,' : "name: 'readContext'",
          ),
          component: component('exposeComponent(SummaryCard', 'review'),
          schema: component('title: s.string(', "s.string('A clear"),
          plan: section('Render the plan', render, render)(render),
        };
      }
      const resource = react ? '= useChat({' : '= chatResource({';
      const prose = react ? '<ProseRenderer' : '<hb-prose';
      const render = section(
        'Render streaming Markdown',
        prose,
        react ? '</ProseRenderer>' : '/>',
      );
      const text = render(
        react ? '{message.recipe?.kind' : '[text]=',
        'message.content',
      );
      const completion = render(
        react ? 'isComplete={' : '[isComplete]',
        react ? 'message.id !==' : '[isComplete]',
      );
      const citation = render(react ? 'onCitationClick=' : '(citationClick)=');
      const stream = section(
        'Stream a reply',
        resource,
        react ? '});' : 'workbenchTextSystem,',
      )(resource, 'workbenchTextSystem,');
      return {
        ...common,
        prompt: render(prose, react ? 'isComplete={' : '[isComplete]'),
        request: stream,
        markdown: stream,
        parse: text,
        render: render(prose, react ? 'isComplete={' : '[isComplete]'),
        marker: text,
        definition: completion,
        citation,
        cancel: completion,
      };
    }

    case 'first-plan': {
      const example = file(paths[1]);
      return {
        ...chat(),
        error: error(),
        request: example(
          'Describe the card props',
          'exposeComponent(PlanCard',
          '}),',
          'title: s.string',
          "s.string('A concise action",
        ),
        component: example(
          'Expose one preview',
          'exposeComponent(PlanCard',
          '}),',
          'exposeComponent(PlanCard',
          "name: 'SummaryCard'",
        ),
        partialTitle: parsed(),
        parse: parsed(),
        render: example(
          'Render the preview',
          react ? 'chat.messages.map(' : '@for (message of chat.value()',
          react ? ')}' : '}',
          react ? '{message.ui}' : '<hb-render-message',
        ),
      };
    }
    case 'generative-ui':
    case 'request-transformation':
    case 'debugging':
      return {
        ...chat(),
        error: error(),
        component: sdk(
          'Expose a trusted card',
          'exposeComponent(SummaryCard',
          '}),',
          'exposeComponent(SummaryCard',
          "name: 'SummaryCard'",
        ),
        partialTitle: parsed(),
        parse: parsed(),
        render: card(),
        accept: accept(),
        ...(lesson === 'generative-ui'
          ? {
              request: sdk(
                'Describe the card props',
                'exposeComponent(SummaryCard',
                '}),',
                'title: s.string',
                'steps: s.streaming.array',
              ),
            }
          : {}),
        ...(lesson === 'debugging'
          ? {
              request: file('runtime/workbench-transport.ts')(
                'Send a request',
                "'request',",
                'const response = await transport.send(request)',
                'requestId: request.requestId',
                'input: request.input',
              ),
              response: file('runtime/workbench-transport.ts')(
                'Read the HTTP response',
                'fetchImpl: async',
                'request.requestId,',
                'status: response.status',
                'url: response.url',
              ),
            }
          : {}),
        ...(lesson === 'request-transformation'
          ? {
              transform: file('server/workbench-transform.ts')(
                'Add server policy',
                'export async function transformWorkbenchRequest',
                '}',
                '...options,',
                ".join('",
              ),
            }
          : {}),
      };
    case 'conversation':
    case 'system-instructions': {
      const resource = react ? '= useChat({' : '= chatResource({';
      return {
        ...chat(),
        error: error(),
        request:
          lesson === 'conversation'
            ? sdk(
                'Send a message in context',
                'store.send(content)',
                'chat.sendMessage(user)',
                'chat.sendMessage(user)',
              )
            : sdk(
                'Set browser instructions',
                resource,
                'workbenchTextSystem,',
                'workbenchBrowserInstructions',
              ),
        ...(lesson === 'system-instructions'
          ? {
              policy: file('server/workbench-app.ts')(
                'Apply the server instructions',
                ": lesson === 'conversation'",
                '? workbenchInstructionsSystem',
                "lesson === 'system-instructions'",
                '? workbenchInstructionsSystem',
              ),
            }
          : {}),
        response: sdk(
          'Read the reply',
          "typeof message.content === 'string'",
          'store.recordRecipe(',
          "typeof message.content === 'string'",
          'message.content !==',
        ),
        parse: sdk(
          'Capture the reply',
          'store.recordRecipe(',
          ');',
          "{ kind: 'text', markdown: message.content }",
        ),
        render: sdk(
          'Render plain text',
          react ? '<p style={{ whiteSpace' : '<p style="white-space',
          '</p>',
          "message.recipe?.kind === 'text'",
          ': message.content',
        ),
      };
    }
    case 'structured-output':
    case 'streaming':
    case 'schemas': {
      const runtime = file('runtime/workbench.ts');
      const streaming = lesson === 'streaming';
      return {
        ...chat(),
        error: error(),
        schema: runtime(
          'Define the response schema',
          streaming
            ? 'const workbenchStreamingPlanSchema ='
            : 'const workbenchPlanSchema =',
          streaming ? ');' : '});',
          streaming ? 'title: s.streaming.string' : 'title: s.string',
          'steps: s.streaming.array',
        ),
        response: sdk(
          'Read incoming data',
          'const serialized = JSON.stringify(message.preview)',
          'store.parsed(message.preview)',
          'JSON.stringify(message.preview)',
        ),
        partialTitle: parsed('preview'),
        ...(streaming ? { firstStep: parsed('preview') } : {}),
        parse: parsed('preview'),
        render: sdk(
          'Render typed data',
          react ? '<SummaryCard' : '<app-structured-workbench-summary',
          '/>',
          react ? 'title={message.preview' : '[title]="plan.title',
          react ? 'steps={message.preview' : '[steps]="plan.steps',
        ),
        accept: runtime(
          'Commit a reviewed plan',
          'accept(proposal) {',
          "record('accept', application)",
          'revision: application.revision + 1,',
          'plan: { title: proposal.title',
        ),
      };
    }
    case 'decisions':
      return {
        ...decision(),
        request: sdk(
          'Ask for a decision',
          react ? '= useDecision({' : '= decisionResource({',
          'revision: request.application.revision',
          'schema: workbenchDecisionSchema',
          'input:',
        ),
        decision: sdk(
          'Read the selected action',
          'store.recordDecision(',
          ');',
          'nextAction:',
        ),
        parse: sdk(
          'Read the confidence',
          'store.recordDecision(',
          ');',
          'confidence:',
        ),
        render: sdk(
          'Show the recommendation',
          react ? '<h2>{message.decision' : '<h2>{{ decision.nextAction',
          react ? '</p>' : 'Confidence:',
          'Confidence:',
        ),
        choose: sdk('Use the suggestion', 'store.applyDecision()'),
      };
    case 'predictions':
      return {
        ...decision(),
        request: sdk(
          'Identify the current context',
          'store.send(prompt)',
          'application: workbenchApplicationInput',
          'contextId: user.id',
        ),
        suggest: sdk(
          'Read the suggestions',
          react
            ? 'isWorkbenchPredictions(completion.result)'
            : 'const output = this.resource.value()',
          react ? '...completion.result' : '...output',
        ),
        parse: sdk(
          'Match the response to the request',
          'isWorkbenchPredictions(',
          'request.contextId,',
          'contextId === request.contextId',
          'store.recordRecipe(',
        ),
        render: sdk('Display each suggestion', '<h2>', 'suggestion.reason'),
        choose: sdk(
          'Accept a suggestion',
          'store.acceptPrediction(suggestion.actionId)',
        ),
        dismiss: sdk(
          'Dismiss a suggestion',
          'store.dismissPrediction(suggestion.actionId)',
        ),
      };
    case 'ui-selection':
      return {
        ...decision(),
        request: sdk(
          'Choose from trusted views',
          react ? '= useUiDecision({' : '= uiDecisionResource({',
          react ? 'candidates,' : "optionOrder: 'declared'",
          'candidates,',
        ),
        decision: sdk(
          'Check the confidence',
          'const confidence = workbenchSelectionConfidence',
          'if (confidence === null)',
          'const confidence',
        ),
        parse: sdk(
          'Record the selected views',
          'store.recordRecipe(',
          'request.requestId,',
          "{ kind: 'selection', selected, confidence }",
        ),
        render: sdk(
          'Preview the choice',
          react
            ? 'message.recipe.selected.map('
            : '@for (id of message.recipe.selected;',
          react ? '<PlanSteps key=' : '<app-workbench-plan-steps',
          "id === 'summary'",
          react ? '<PlanSteps key=' : '<app-workbench-plan-steps',
        ),
        choose: sdk('Use the suggested view', 'store.applySelection()'),
        manual: sdk(
          'Choose a view manually',
          react ? 'const manual =' : 'protected manual(',
          'store.manualSelection(id)',
          'store.manualSelection(id)',
        ),
      };
    case 'ui-kits':
    case 'ui-chatbot': {
      const resolve = (name: string) =>
        sdk(
          'Resolve ' + name,
          'exposeComponent(',
          'fallback: KitFallback',
          name === 'SummaryCard' ? ': KitSummaryCard' : '? ' + name,
        );
      return {
        ...chat(),
        error: error(),
        schema: sdk(
          'Read the registry and schema',
          'store.recordUiKit({',
          '});',
          'registryMap: kit.registry',
          'serializedSchema: kit.serializedSchema',
        ),
        handler: sdk(
          'Read the accepted plan',
          'handler: async',
          'return result',
          'const result',
          'return result',
        ),
        component: resolve('SummaryCard'),
        ...(lesson === 'ui-kits'
          ? { selectStepsCard: resolve('StepsCard') }
          : { selectPlanReading: resolve('PlanReading') }),
        partialTitle: parsed(),
        parse: parsed(),
        render: sdk(
          'Render the summary',
          react
            ? 'export function KitSummaryCard'
            : 'data-ui-component="SummaryCard"',
          react ? '}' : '<h2>',
          react ? 'return <ProposalCard' : 'data-ui-component="SummaryCard"',
        ),
        stepsCard: sdk(
          'Render the ordered steps',
          react ? 'export function StepsCard' : 'data-ui-component="StepsCard"',
          react ? '}' : '<h2>',
          react ? 'return <ProposalCard' : 'data-ui-component="StepsCard"',
        ),
        reading: sdk(
          'Show the read-only report',
          react
            ? 'export function PlanReading'
            : 'data-ui-component="PlanReading"',
          '<h2>',
          'PlanReading · read-only',
        ),
        accept: accept(),
      };
    }
    case 'message-history':
    case 'save-text-conversations': {
      const history = file('runtime/workbench-history-client.ts');
      const memory = lesson === 'message-history';
      return {
        ...chat(),
        error: history(
          'Handle an unsuccessful reply',
          'store.settle(',
          ');',
          'sdk.error',
          "? 'error'",
        ),
        render: historyResponse(sdk, react),
        choose: history(
          'Select a storage slot',
          'select(slot:',
          '},',
          'readWorkbenchHistory(',
          'selectedSlot: slot',
        ),
        save: memory
          ? history(
              'Keep a text copy',
              'keep() {',
              "'keep',",
              'const encoded',
              'retained: decodeWorkbenchHistory',
            )
          : history(
              'Save to the selected slot',
              'save() {',
              "'save');",
              'const saved = writeWorkbenchHistory',
              ');',
            ),
        state: history(
          'Clear the messages',
          'const source =',
          ': { version: 1, messages: [] }',
          'messages: []',
        ),
        restore: history(
          memory ? 'Restore the retained copy' : 'Load the saved conversation',
          'const source =',
          'setMessages(messages)',
          memory ? '? current.retained' : '? current.saved.document',
        ),
      };
    }
    case 'agent-decisions': {
      const agent = file('server/workbench-agent.ts');
      return {
        ...chat(),
        error: sdk(
          'Handle a failed request',
          'sendMessage(message)',
          'failSend(',
          'failSend(',
        ),
        decision: agent(
          'Decode the route',
          'const response = await options.classify',
          'const confidence = decision.meta.route.confidence',
          'const decision = decodeDecision',
          'const confidence',
        ),
        handler: agent(
          'Dispatch to a handler',
          'const fallback = !valid',
          'handler: fallback',
          'confidence < 0.75',
          'handler: fallback',
        ),
        render: file('runtime/workbench-authoring-controls.ts')(
          'Show the handler reply',
          "if (typeof message['content']",
          'return [paragraph]',
          'paragraph.textContent',
        ),
      };
    }
    case 'json-parser':
    case 'natural-forms': {
      const author = file('runtime/workbench-authoring.ts');
      const parser = react ? '= useJsonParser(' : '= injectJsonParser(';
      const json = react ? 'const json =' : 'readonly json =';
      return {
        ...chat(),
        error: sdk(
          'Handle a failed request',
          'sendMessage(message)',
          'failSend(',
          'failSend(',
        ),
        ...(lesson === 'natural-forms'
          ? {
              continuation: sdk(
                'Continue with the tool result',
                'tools:',
                react ? '[readContext]' : "name: 'readContext'",
              ),
            }
          : {}),
        response: sdk('Read assistant JSON', json, parser, json, '?.json ??'),
        parse:
          lesson === 'natural-forms'
            ? author(
                'Validate the draft',
                'function decodeWorkbenchAuthoringDocument',
                '}',
                'return normalizeWorkbenchAuthoringPlan(JSON.parse(json))',
              )
            : sdk('Parse the stream', json, parser, parser),
        validate: author(
          'Validate the original JSON',
          'function decodeWorkbenchAuthoringDocument',
          '}',
          'return normalizeWorkbenchAuthoringPlan(JSON.parse(json))',
        ),
        handler: sdk(
          'Read the applied plan',
          'handler: async',
          'return result',
          'const result',
          'return result',
        ),
        render:
          lesson === 'json-parser'
            ? author(
                'Check source completion',
                "if (status === 'loading'",
                ": 'stopped';",
                "return status === 'complete'",
                "? 'complete'",
              )
            : file('runtime/workbench-authoring-controls.ts')(
                'Preview the parsed draft',
                "source !== 'error' && !authoring?.parser.error",
                'steps.replaceChildren(',
                'title.textContent',
                'steps.replaceChildren(',
              ),
        review: author(
          'Review a copy',
          'review: () => active()',
          'apply: () => active()',
          'store.reviewAuthoring()',
        ),
        edit: author(
          'Edit the review copy',
          'review: () => active()',
          'apply: () => active()',
          'edit: (field:',
          'store.editAuthoring',
        ),
        accept: author(
          'Apply a reviewed draft',
          'review: () => active()',
          'apply: () => active()',
          'store.applyAuthoring',
        ),
      };
    }
    case 'shared-state':
    case 'activities':
    case 'interrupts': {
      const server = file('server/workbench-workflows.ts');
      return {
        ...chat(),
        error: error(),
        render: sdk(
          'Render the reply',
          "message.role === 'user' || message.role === 'assistant'",
          '</p>',
          'message.content',
        ),
        ...(lesson === 'shared-state'
          ? {
              edit: sdk(
                'Replace shared state',
                react ? '...(chat.state' : '...(this.chat.state()',
                'chat.setState(state)',
                'chat.setState(state)',
              ),
              draft: server(
                'Start a draft',
                "const state = { ...input.state, status: 'draft'",
                'EventType.STATE_SNAPSHOT',
              ),
              ready: server(
                'Mark the reply ready',
                'type: EventType.STATE_DELTA',
                "value: 'ready'",
                "value: 'ready'",
              ),
            }
          : {}),
        ...(lesson === 'activities'
          ? {
              progress: server(
                'Check plan context',
                'const activityId =',
                'replace: true',
                'type: EventType.ACTIVITY_SNAPSHOT',
                "stage: 'context-checked'",
              ),
              ready: server(
                'Finish the same activity',
                'type: EventType.ACTIVITY_DELTA',
                "value: 'reply-complete'",
                'messageId: activityId',
                "value: 'reply-complete'",
              ),
            }
          : {}),
        ...(lesson === 'interrupts'
          ? {
              approve: sdk(
                'Wait for the batch',
                'store.recordWorkflow({',
                '});',
                'pendingInterrupts:',
              ),
              edit: sdk(
                'Collect the approval',
                "type: 'approval-draft'",
                '});',
              ),
              resume: sdk(
                'Resume the same batch',
                'const options = workflowResumeOptions(',
                'chat.resume(options)',
                'chat.resume(options)',
              ),
            }
          : {}),
      };
    }
    case 'javascript-runtime': {
      const session = file('runtime/workbench-javascript-session.ts');
      return {
        prompt: sdk('Run JavaScript in QuickJS', 'execute: (code, signal) =>'),
        execute: sdk('Run JavaScript in QuickJS', 'execute: (code, signal) =>'),
        handler: sdk(
          'Expose a read-only host function',
          react ? '= useRuntimeFunction({' : 'createRuntimeFunction({',
          react ? '});' : '}),',
          'handler: async',
          'readPlan(args, signal)',
        ),
        validate: file('runtime/workbench-javascript.ts')(
          'Validate the host arguments',
          'const input = object(args)',
          'readPlan revision must match',
          "!Number.isSafeInteger(input['revision'])",
          'readPlan requires exactly',
        ),
        render: session(
          'Show the runtime output',
          'output.textContent = captured',
          'Run visible JavaScript in QuickJS.',
          'format(captured.outcome)',
        ),
        error: session(
          'Capture a failed run',
          'const outcome = {',
          'capture(run);',
          "status: 'error', outcome",
        ),
        cancel: session(
          'Stop the runtime',
          "store.settle('cancelled')",
          'run.abort.abort()',
          'run.abort.abort()',
        ),
      };
    }
    case 'local-models': {
      const local = file('runtime/workbench-local-controls.ts');
      return {
        ...chat(),
        prepare: local(
          'Prepare the local model',
          'await prepareLocalModel({',
          "state: 'ready'",
          'await prepareLocalModel({',
          'signal: operation.controller.signal',
        ),
        request: file('runtime/workbench-local-models.ts')(
          'Run on the device',
          "store.record('source', { source: 'local-model' });",
          'const native = captureLocalMetadata',
          'const response = await capture.send',
          '});',
        ),
        parse: local(
          'Read local plan data',
          'const origin = message?.id',
          'store.parsed(message.preview)',
          'store.parsed(message.preview)',
        ),
        render: sdk(
          'Preview the local plan',
          react
            ? 'workbenchStructuredProps(message.preview) ?'
            : '<app-local-models-workbench-plan',
          '/>',
          react ? 'title: message.preview' : '[title]="plan.title',
          react ? 'steps: message.preview' : '[steps]="plan.steps',
        ),
        accept: sdk('Accept the local plan', 'store.accept(proposal)'),
        error: local(
          'Handle local model errors',
          'run.error &&',
          "store.settle('error')",
          "store.settle('error')",
        ),
      };
    }
    case 'public-endpoint':
    case 'server-threads': {
      const server = file('server/thread-app.ts');
      const browser = file('runtime/workbench-server-history.ts');
      return {
        ...chat(),
        error: error(),
        render: historyResponse(sdk, react),
        policy: file('server/workbench-threads.ts')(
          'Require a session',
          'if (!session(req))',
          'next();',
          'if (!session(req))',
          'res.status(401)',
        ),
        allow: file('server/workbench-threads.ts')(
          'Pass the authenticated request',
          'if (!session(req))',
          'next();',
          'next();',
        ),
        owner: server(
          'Check conversation ownership',
          'const snapshot = await options.store.read(',
          'res.status(404)',
          'res.status(404)',
        ),
        restore: browser(
          'Load the saved conversation',
          'await options.replace(id, document.messages)',
          "'loaded-server',",
          'await options.replace(id, document.messages)',
        ),
        save: browser(
          'Save the current version',
          'const expectedVersion = state.version',
          'if (!result || !current(result.ticket))',
          'expectedVersion: state.version',
          'messages: JSON.parse(encoded)',
        ),
        compete: browser(
          'Write from another client',
          'async competingSave() {',
          '},',
          "'competing-client-save'",
          'expectedVersion: state.version',
        ),
        conflict: server(
          'Reject a stale write',
          'const saved = await options.store.compareAndSwap',
          'Conversation changed; reload before saving',
          'if (!saved)',
          'Conversation changed; reload before saving',
        ),
      };
    }
    case 'production-recovery': {
      const client = file('runtime/workbench-production-client.ts');
      return {
        ...chat(),
        error: client(
          'Report a recovery error',
          'const fail = (error: unknown)',
          '});',
          'error: ',
        ),
        restore: client(
          'Read thread recovery',
          'const recovery = readProductionRecovery',
          'application: recovery.application',
          'const recovery = readProductionRecovery',
        ),
        approve: sdk(
          'Wait for approval',
          'pending: ',
          'chat.resume(options)',
          'pending: ',
        ),
        resume: sdk(
          'Resume the paused run',
          'restore: (snapshot, options)',
          'chat.resume(options)',
          'chat.resume(options)',
        ),
        handler: file('server/production/route.ts')(
          'Run the approved tool',
          'returnDirect: true',
          'default: acceptPlan',
          'default: acceptPlan',
        ),
        accept: client(
          'Read the application receipt',
          'disposition: recovery.disposition',
          'Application receipt observed',
          'application: recovery.application',
          'Application receipt observed',
        ),
        render: sdk(
          'Read recovered state',
          'store.recordWorkflow({',
          '});',
          'state:',
        ),
      };
    }
  }
}

function historyResponse(sdk: Section, react: boolean) {
  return sdk(
    'Render SDK messages',
    'wb-history-reply',
    '</p>',
    react ? "? message['content']" : "text(message['content'])",
  );
}
