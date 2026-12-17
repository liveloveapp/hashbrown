import { example, type Examples, template } from './example';

/** Patterns shared by the chat, tool and structured streaming lessons. */
export function chatExamples(react: boolean, lesson: string): Examples {
  const chat = react ? 'chat' : 'this.chat';
  const send = example(`${chat}.sendMessage({
  role: 'user',
  content: prompt,
});`);
  const stop = example(`${chat}.stop();`);
  const failed = template(
    react,
    `{chat.error && (
  <p role="alert">Request failed.</p>
)}`,
    `@if (chat.error()) {
  <p role="alert">Request failed.</p>
}`,
  );
  const tool = `${react ? 'const readContext = useTool' : 'readonly readContext = createTool'}({
  name: 'readContext',
  description: 'Read the saved plan.',
  handler: async () => ${react ? 'readPlan()' : 'this.plan()'},${react ? '\n  deps: [readPlan],' : ''}
});`;
  const connect = `${react ? 'const chat = useUiChat' : 'readonly chat = uiChatResource'}({
  system: 'Read the plan before editing.',
  components: [summary],
  tools: [${react ? '' : 'this.'}readContext],
  transport,
});`;
  const first = lesson === 'first-plan';
  const card = `const summary = exposeComponent(${first ? 'PlanCard' : 'SummaryCard'}, {
  name: 'SummaryCard',
  description: 'Show a two-step plan.',
  ${react ? 'props' : 'input'}: {
    title: s.string('Plan title'),
    steps: s.streaming.array(
      'Steps', s.string('Action'),
    ),
  },
  children: false,
});`;
  const accept = template(
    react,
    `<button onClick={() => save(plan)}>
  Accept plan
</button>`,
    `<button (click)="save(plan)">
  Accept plan
</button>`,
  );
  const render = template(
    react,
    `{message.role === 'assistant' && (
  <article>{message.ui}</article>
)}`,
    `@if (message.role === 'assistant') {
  <hb-render-message [message]="message" />
}`,
    react ? 'message.ui' : 'hb-render-message',
  );
  const plan = template(
    react,
    `function SummaryCard({ title, steps }: Plan) {
  return (
    <PlanCard title={title} steps={steps} />
  );
}`,
    `<app-plan-card
  [title]="title()"
  [steps]="steps()"
/>`,
    react ? 'PlanCard' : 'app-plan-card',
  );
  const common = { prompt: send, request: send, cancel: stop, error: failed };
  switch (lesson) {
    case 'tools':
      return {
        ...common,
        prompt: example(tool),
        call: example(tool, 'name:'),
        handler: example(tool, 'handler:'),
        continuation: example(connect, 'tools:'),
        component: example(card, 'name:'),
        schema: example(card, 'title:', 'Steps'),
        plan,
      };
    case 'generative-ui':
    case 'first-plan':
    case 'debugging':
    case 'request-transformation':
      return {
        ...common,
        component: example(card, 'name:'),
        parse: example(card, 'title:', 'Steps'),
        render: first ? render : plan,
        accept,
        request:
          lesson === 'debugging'
            ? example(`const { requestId, attempt } = request;
const response = await transport.send(request);`)
            : lesson === 'request-transformation'
              ? send
              : example(card),
        response: example(
          `const transport = createHttpTransport({
  baseUrl: '/api/chat',
  fetchImpl: async (...args) => {
    const response = await fetch(...args);
    logResponse(response.status, response.url);
    return response;
  },
});`,
          'response.status',
        ),
        transform: example(
          `return {
  ...options,
  instructions: [
    options.instructions,
    context.policy,
  ].filter(Boolean).join('\\n\\n'),
};`,
          'context.policy',
        ),
      };
    case 'structured-output':
    case 'schemas':
    case 'streaming': {
      const schema = `const plan = s.object('Plan', {
  title: s.${lesson === 'streaming' ? 'streaming.' : ''}string('Title'),
  steps: s.streaming.array(
    'Two steps', s.string('Action'),
  ),
});`;
      const structured = `${react ? 'const chat = useStructuredChat' : 'readonly chat = structuredChatResource'}({
  system: 'Propose two steps.',
  schema: plan,
  transport,
});`;
      return {
        ...common,
        schema: example(
          schema,
          lesson === 'streaming' ? 'streaming.string' : 'streaming.array',
        ),
        request: example(structured),
        response: example(structured, 'schema:'),
        parse: example(
          `if (message.role === 'assistant') {
  const title = message.content?.title ?? '';
  const steps = message.content?.steps ?? [];
}`,
          'title',
          'steps',
        ),
        render: template(
          react,
          `<PlanCard
  title={message.content?.title ?? ''}
  steps={message.content?.steps ?? []}
/>`,
          `<app-plan-card
  [title]="plan.title ?? ''"
  [steps]="plan.steps ?? []"
/>`,
          'steps',
        ),
        accept,
      };
    }
    case 'conversation':
    case 'system-instructions':
    case 'prose': {
      const text = `${react ? 'const chat = useChat' : 'readonly chat = chatResource'}({
  system: '${lesson === 'prose' ? 'Cite the return policy.' : 'Keep answers concise.'}',
  transport,
});`;
      if (lesson !== 'prose')
        return {
          ...common,
          policy: example(text, 'system:'),
          request: example(text),
          response: example(
            react
              ? 'const messages = chat.messages;'
              : 'const messages = this.chat.value();',
          ),
          parse: example(
            `if (message.role === 'assistant') {
  const text = message.content;
}`,
            'content',
          ),
          render: template(
            react,
            '<p>{message.content}</p>',
            '<p>{{ message.content }}</p>',
          ),
        };
      const prose = `<ProseRenderer
  isComplete={!chat.isLoading}
  onCitationClick={showReference}
>
  {message.content}
</ProseRenderer>`;
      const angular = `<hb-prose
  [text]="message.content"
  [isComplete]="!chat.isLoading()"
  (citationClick)="showReference($event)"
/>`;
      const renderer = (key: string) => template(react, prose, angular, key);
      const reference = `Returns are accepted within 30 days.[^1]

[^1]: https://example.com/returns`;
      return {
        ...common,
        prompt: renderer('isComplete'),
        markdown: example(text),
        parse: renderer('message.content'),
        render: renderer(react ? 'ProseRenderer' : 'hb-prose'),
        marker: example(reference, '30 days', undefined, 'markdown'),
        definition: example(reference, 'https:', undefined, 'markdown'),
        citation: renderer('showReference'),
        cancel: renderer('isComplete'),
      };
    }
    default:
      return common;
  }
}
