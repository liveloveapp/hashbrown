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
        partialTitle: example(card, 'title:'),
        parse: example(card, 'steps:', 'Steps'),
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
      const fields = `if (message.role === 'assistant') {
  const title = message.preview?.title ?? '';
  const steps = message.preview?.steps ?? [];
}`;
      return {
        ...common,
        schema: example(
          schema,
          lesson === 'streaming' ? 'streaming.string' : 'streaming.array',
        ),
        request: example(structured),
        response: example(
          `if (message.role === 'assistant') {
  const json = JSON.stringify(message.preview);
}`,
          'message.preview',
        ),
        partialTitle: example(fields, 'const title'),
        ...(lesson === 'streaming'
          ? {
              firstStep: example(
                `if (message.role === 'assistant') {
  const firstStep = message.preview?.steps?.[0];
}`,
                'firstStep',
              ),
            }
          : {}),
        parse: example(fields, 'const steps'),
        render: template(
          react,
          `<PlanCard
  title={message.preview?.title ?? ''}
  steps={message.preview?.steps ?? []}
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
      const system =
        lesson === 'system-instructions'
          ? 'Explain a plan for planting a garden.'
          : lesson === 'prose'
            ? 'Cite the return policy.'
            : 'Keep answers concise.';
      const text = `${react ? 'const chat = useChat' : 'readonly chat = chatResource'}({
  system: '${system}',
  transport,
});`;
      if (lesson !== 'prose')
        return {
          ...common,
          policy: example(
            `const history = input.messages.filter(
  m => m.role !== 'system' && m.role !== 'developer',
);
const messages = [
  {
    id: 'app-policy',
    role: 'system',
    content: 'Explain the trusted UI demo plan.',
  },
  ...history,
];`,
            "role: 'system'",
            'content:',
          ),
          request: lesson === 'conversation' ? send : example(text, 'system:'),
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
      const reference = `## Returns

A receipt is required within 30 days.[^1]

[^1]: https://example.com/returns`;
      return {
        ...common,
        prompt: renderer('isComplete'),
        request: example(text),
        markdown: example(reference, '## Returns', undefined, 'markdown'),
        parse: renderer('message.content'),
        render: renderer(react ? 'ProseRenderer' : 'hb-prose'),
        marker: example(reference, '30 days', undefined, 'markdown'),
        definition: example(reference, 'https:', undefined, 'markdown'),
        citation: renderer('showReference'),
        cancel: example(
          react
            ? `<>
  <button onClick={() => chat.stop()}>Stop</button>
  <ProseRenderer isComplete={!chat.isLoading}>
    {message.content}
  </ProseRenderer>
</>`
            : `<button (click)="chat.stop()">Stop</button>
<hb-prose
  [text]="message.content"
  [isComplete]="!chat.isLoading()"
/>`,
          'chat.stop()',
          'isComplete',
          react ? 'tsx' : 'html',
        ),
      };
    }
    default:
      return common;
  }
}
