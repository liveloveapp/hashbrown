import { example, type Examples, template } from './example';

/** Decisions, local execution, parser and component registry patterns. */
export function interactiveExamples(react: boolean, lesson: string): Examples {
  const ref = react ? '' : 'this.';
  const read = react ? '' : '()';
  const action = (label: string, handler: string) =>
    template(
      react,
      `<button onClick={() => ${handler}}>
  ${label}
</button>`,
      `<button (click)="${handler}">
  ${label}
</button>`,
    );
  const handler = example(
    react
      ? `const readContext = useTool({
  name: 'readContext',
  description: 'Read the saved plan.',
  handler: async () => readPlan(),
  deps: [readPlan],
});`
      : `readonly readContext = createTool({
  name: 'readContext',
  description: 'Read the saved plan.',
  handler: async () => this.plan(),
});`,
    'handler:',
  );
  switch (lesson) {
    case 'decisions':
    case 'ui-selection':
    case 'predictions': {
      const selection = lesson === 'ui-selection';
      const suggestions = lesson === 'predictions';
      const name = selection
        ? 'selection'
        : suggestions
          ? 'completion'
          : 'decision';
      const start = selection
        ? react
          ? 'useUiDecision'
          : 'uiDecisionResource'
        : suggestions
          ? react
            ? 'useStructuredCompletion'
            : 'structuredCompletionResource'
          : react
            ? 'useDecision'
            : 'decisionResource';
      const system = selection
        ? 'Choose the best view.'
        : suggestions
          ? 'Suggest next steps.'
          : 'Choose the next action.';
      const setup = `${react ? 'const' : 'readonly'} ${name} = ${start}({
  input: ${react ? 'request' : 'this.request'},
  system: '${system}',
  ${
    selection
      ? `candidates,
  select: 'one',
  minConfidence: 0.75,`
      : 'schema,'
  }
  transport,
});`;
      const prompt = example(setup, 'input:');
      const resource = ref + name;
      const shared = {
        prompt,
        request: example(setup),
        cancel: example(`${resource}${selection ? '.decision' : ''}.stop();`),
        error: example(`const error = ${resource}.error${read};
if (error) reportError(error);`),
      };
      if (selection)
        return {
          ...shared,
          decision: example(
            `const meta = ${resource}.decision.meta${read};
const pick = meta && 'pick' in meta ? meta.pick : null;
const score =
  pick && 'confidence' in pick ? pick.confidence : null;
const confidence = typeof score === 'number' ? score : null;`,
            'const pick',
            'const confidence',
          ),
          parse: example(`const selected = ${resource}.ids${read};`),
          render: template(
            react,
            `<section>{selection.ui}</section>`,
            `@for (id of selection.ids(); track id) {
  @if (id === 'summary') {
    <app-plan-summary />
  } @else {
    <app-plan-steps />
  }
}`,
          ),
          choose: action('Use view', 'apply(selected)'),
          manual: example(
            `${resource}.decision.stop();
${ref}selectView(id);`,
            'selectView',
          ),
        };
      if (suggestions)
        return {
          ...shared,
          suggest: example(
            `const output = ${resource}.${react ? 'output' : 'value()'};
const suggestions = output?.suggestions ?? [];`,
            'suggestions',
          ),
          parse: example(
            `const output = ${resource}.${react ? 'output' : 'value()'};
if (output?.contextId === request.contextId) {
  showSuggestions(output);
}`,
            'contextId',
          ),
          render: template(
            react,
            '<p>{suggestion.reason}</p>',
            '<p>{{ suggestion.reason }}</p>',
          ),
          choose: action('Accept', 'accept(suggestion.actionId)'),
          dismiss: action('Dismiss', 'dismiss(suggestion.actionId)'),
        };
      const decision = `const value = ${resource}.value${read};
const meta = ${resource}.meta${read};

const next = value?.nextAction;
const confidence = meta?.nextAction.confidence;`;
      return {
        ...shared,
        decision: example(decision, 'const next', 'confidence'),
        parse: example(decision, 'confidence'),
        render: template(react, '<h2>{next}</h2>', '<h2>{{ next }}</h2>'),
        choose: template(
          react,
          `<button
  disabled={confidence < 0.75}
  onClick={() => apply(next)}
>
  Use suggestion
</button>`,
          `<button
  [disabled]="confidence < 0.75"
  (click)="apply(next)"
>
  Use suggestion
</button>`,
          'apply(next)',
        ),
      };
    }
    case 'agent-decisions':
      return {
        decision: example(`const decision = decodeDecision(schema, response);
const confidence = decision.meta.route.confidence;`),
        handler: example(
          `const route =
  confidence >= 0.75 && confidence <= 1
    ? decision.value.route
    : 'clarify';

const reply = route === 'outline'
  ? outline(plan)
  : route === 'record'
    ? recordDemo(plan)
    : 'Please clarify.';`,
          'confidence >=',
          "'clarify'",
        ),
        render: template(
          react,
          '<p>{message.content}</p>',
          '<p>{{ message.content }}</p>',
        ),
      };
    case 'json-parser':
    case 'natural-forms': {
      const parser = react
        ? `const json = assistant?.json ?? '';
const parser = useJsonParser(json, planSchema);`
        : `readonly json = computed(
  () => this.assistant()?.json ?? '',
);
readonly parser = injectJsonParser(
  this.json, planSchema,
);`;
      const source = `const sourceComplete =
  !${ref}chat.isLoading${read} &&
  !${ref}chat.error${read} &&
  !${ref}chat.recovery${read}.required &&
  ${ref}chat.lastRunFinishReason${read} === 'stop';`;
      const validate = example(
        `${source}
const parsed = ${ref}parser.parserState${read}.complete;
if (sourceComplete && parsed && !${ref}parser.error${read}) {
  try {
    const plan = validatePlan(JSON.parse(${ref}json${read}));
  } catch (error) {
    reportError(error);
  }
}`,
        'validatePlan',
      );
      return {
        response: example(parser, '?.json'),
        ...(lesson === 'natural-forms'
          ? {
              continuation: example(
                `${react ? 'const chat = useChat' : 'readonly chat = chatResource'}({
  system: 'Read the current plan before drafting.',
  tools: [${ref}readContext],
  transport,
});`,
                'tools:',
              ),
            }
          : {}),
        parse:
          lesson === 'natural-forms' ? validate : example(parser, 'Parser('),
        handler,
        validate,
        render:
          lesson === 'json-parser'
            ? example(source, 'lastRunFinishReason')
            : template(
                react,
                `<h2>{parser.value?.title}</h2>`,
                `<h2>{{ parser.value()?.title }}</h2>`,
              ),
        review: example(`const draft = {
  title: plan.title,
  steps: [...plan.steps],
};`),
        edit: example(
          react
            ? `setDraft(current => ({
  ...current,
  title,
}));`
            : `this.draft.update(current => ({
  ...current,
  title,
}));`,
          'title',
        ),
        accept: action('Apply', 'apply(draft)'),
      };
    }
    case 'javascript-runtime': {
      const execute = `const result = await ${ref}runtime.run(
  code, signal,
);`;
      return {
        prompt: example(execute),
        execute: example(execute),
        handler: example(
          `${react ? 'const read = useRuntimeFunction' : 'readonly read = createRuntimeFunction'}({
  name: 'readPlan',
  description: 'Read a specific revision.',
  args: revisionSchema,
  result: planSchema,
  handler: (args, signal) =>
    ${ref}readPlan(args, signal),${react ? '\n  deps: [readPlan],' : ''}
});`,
          'handler:',
          'readPlan(args',
        ),
        validate: example(
          `if (Object.keys(args).length !== 1 ||
    !Object.hasOwn(args, 'revision') ||
    !Number.isSafeInteger(args.revision) ||
    args.revision < 0) {
  throw new Error('Invalid revision');
}`,
          'isSafeInteger',
          '< 0',
        ),
        render: example(`output.textContent = format(result);`),
        error: example(`const message = error instanceof Error
  ? error.message
  : String(error);`),
        cancel: example('controller.abort();'),
      };
    }
    case 'local-models':
      return {
        prepare: example(`await prepareLocalModel({
  model: getNativeLanguageModel(),
  signal,
  onProgress,
});`),
        request: example(`const transport = experimental_chrome({
  outputLanguage: 'en',
})();`),
        parse: example(
          `if (origin.revision !== revision) return;
const plan = message.preview;`,
          'message.preview',
        ),
        render: template(
          react,
          `<PlanCard
  title={plan.title ?? ''}
  steps={plan.steps ?? []}
/>`,
          `<app-plan-card
  [title]="plan.title ?? ''"
  [steps]="plan.steps ?? []"
/>`,
        ),
        accept: action('Accept plan', 'save(plan)'),
      };
    case 'ui-kits':
    case 'ui-chatbot': {
      const expose = (key: string, component: string, description: string) =>
        example(
          `const ${key} = exposeComponent(${component}, {
  name: '${component}',
  description: '${description}',
  ${react ? 'props' : 'input'}: planProps,
  children: false,
  fallback: KitFallback,
});`,
          'name:',
        );
      const props = `const planProps = {
  title: s.string('Plan title'),
  steps: s.streaming.array('Steps', s.string('Action')),
};`;
      const components =
        lesson === 'ui-kits' ? '[summary, steps]' : '[summary, reading]';
      const kit = `${react ? 'const kit = useUiKit' : 'readonly kit = createUiKit'}({
  components: ${components},
});
${react ? 'const chat = useUiChat' : 'readonly chat = uiChatResource'}({
  system: 'Show the plan.',
  components: [${ref}kit],
  transport,
});`;
      const list = template(
        react,
        `<ol>
  {steps.map((step, i) => (
    <li key={i}>{step}</li>
  ))}
</ol>`,
        `<ol>
  @for (step of steps(); track $index) {
    <li>{{ step }}</li>
  }
</ol>`,
        'steps',
      );
      return {
        schema: example(kit, 'components:'),
        handler,
        component: expose(
          'summary',
          'SummaryCard',
          'Propose a plan for review.',
        ),
        ...(lesson === 'ui-kits'
          ? {
              selectStepsCard: expose(
                'steps',
                'StepsCard',
                'Show ordered steps.',
              ),
            }
          : {
              selectPlanReading: expose(
                'reading',
                'PlanReading',
                'Read the saved plan without editing it.',
              ),
            }),
        partialTitle: example(props, 'title:'),
        parse: example(props, 'steps:'),
        render: template(react, `<h2>{title}</h2>`, `<h2>{{ title() }}</h2>`),
        stepsCard: list,
        reading: example(
          `<article>
  <h2>${react ? '{title}' : '{{ title() }}'}</h2>
  ${list.code.replaceAll('\n', '\n  ')}
</article>`,
          'steps',
          'steps',
          list.language,
        ),
        accept: action('Accept plan', 'save(plan)'),
      };
    }
    default:
      return {};
  }
}
