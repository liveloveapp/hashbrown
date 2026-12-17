import { example, type Examples, template } from './example';

/** The returns lessons switch between transport, browser code and the actual view. */
export function returnsExamples(react: boolean, lesson: string): Examples {
  const chat = react ? 'chat' : 'this.chat';
  const scripted = {
    cancel: example('clearTimeout(timer);'),
    error: example(
      `try {
  renderNext();
} catch (error) {
  clearTimeout(timer);
  reportError(error);
}`,
      'reportError',
    ),
  };
  switch (lesson) {
    case 'tool-grouping':
      return {
        request: example(
          `${chat}.sendMessage({
  role: 'user',
  content: 'Check my last three orders.',
});`,
        ),
        call: example(
          `const result = {
  type: EventType.TOOL_CALL_RESULT,
  toolCallId,
  messageId: toolCallId + '-result',
  role: 'tool',
  content: JSON.stringify({ orderId: 1041 }),
};`,
          'TOOL_CALL_RESULT',
          'content:',
        ),
        handler: example(
          `const calls = message.serverToolCalls ?? [];
const rows = groupServerToolCalls(calls, {
  labels: {
    lookupOrder: {
      group: calls =>
        calls.length + ' orders found',
    },
  },
});`,
          'groupServerToolCalls',
          'orders found',
        ),
        response: example(
          `if (row.kind !== 'group' &&
    row.outcome === 'failure') {
  const message = row.error?.message;
  showFailure(row.toolCallId, message);
}`,
          'row.outcome',
          'row.error',
        ),
        render: template(
          react,
          `<article>
  <strong>{row.label}</strong>
  {row.kind !== 'group' && row.error && (
    <p>{row.error.message}</p>
  )}
</article>`,
          `<article>
  <strong>{{ row.label }}</strong>
  @if (row.kind !== 'group' && row.error) {
    <p>{{ row.error.message }}</p>
  }
</article>`,
          'row.error',
        ),
      };
    case 'subagents':
      return {
        request: example(
          `const starts = ['window', 'receipt'].map(id => ({
  type: EventType.SUBAGENT_STARTED,
  name: 'Returns',
  subagentRunId: runId + '/' + id,
}));`,
          'subagentRunId',
        ),
        progress: example(
          react
            ? 'const runs = chat.subagents;'
            : 'const runs = this.chat.subagents();',
        ),
        handler: example(
          `const rows = runs.map(run => {
  const reply = messages.find(message =>
    message.role === 'assistant' &&
    message.subagentRunId === run.subagentRunId
  )?.content;
  return {
    ...run,
    reply: typeof reply === 'string' ? reply : '',
  };
});`,
          'subagentRunId',
        ),
        ready: example(
          `const finished = {
  type: EventType.SUBAGENT_FINISHED,
  subagentRunId,
};`,
          'SUBAGENT_FINISHED',
        ),
        render: template(
          react,
          `{rows.map(run => (
  <article key={run.subagentRunId}>
    {run.reply}
  </article>
))}`,
          `@for (run of rows; track run.subagentRunId) {
  <article>{{ run.reply }}</article>
}`,
          'subagentRunId',
        ),
      };
    case 'http-retries':
      return {
        request: example(
          `${react ? 'const chat = useChat' : 'readonly chat = chatResource'}({
  system: 'Explain the return policy.',
  transport,
});`,
          'transport',
        ),
        response: example(
          `return new Response('Try again.', {
  status: 429,
  headers: { 'Retry-After': '1' },
});`,
          'status',
          'Retry-After',
        ),
        policy: example(
          `const transport = new HttpTransport({
  baseUrl: url,
  retry: {
    maxRetries: 2,
    maxElapsedMs: 5_000,
    delayMs: 500,
    shouldRetry: ({ status }) => status === 429,
  },
});`,
          'maxElapsedMs',
          'shouldRetry',
        ),
        ready: example(
          `const firstEvent = {
  type: EventType.RUN_STARTED,
  threadId,
  runId,
};`,
          'RUN_STARTED',
        ),
        render: template(
          react,
          `{reply && <p>{reply}</p>}`,
          `@if (reply) { <p>{{ reply }}</p> }`,
        ),
      };
    case 'schema-interop': {
      const order = `const order = z.strictObject({
  orderId: z.string().regex(/^ORD-[0-9]+$/),
}).refine(({ orderId }) => owns(orderId));

const draft = z.toJSONSchema(order, {
  target: 'draft-7',
});
const lookup = s.fromJsonSchema(draft);`;
      return {
        ...scripted,
        prompt: example(order),
        schema: example(order, 'fromJsonSchema'),
        parse: example(
          `const start = push(create(), '{"orderId":"ORD-');
const partial = resolve(start);`,
          'resolve',
        ),
        validate: example(
          `const end = push(start, '1041"}');
const parsed = s.fromJsonAst(lookup, end).result;
if (end.complete && parsed.state === 'match') {
  lookup.validate(parsed.value);
}`,
          'parsed.state',
          'validate',
        ),
        handler: example(
          `const checked = order.safeParse(input);
if (checked.success) {
  lookupOrder(checked.data.orderId);
}`,
          'safeParse',
        ),
        policy: example(
          `const input = { orderId: 'ORD-1099' };
lookup.validate(input); // Valid format
const checked = order.safeParse(input);
if (!checked.success) return; // Wrong account
lookupOrder(checked.data.orderId);`,
          'safeParse',
          'Wrong account',
        ),
        render: template(
          react,
          `{blocked
  ? <p>{blocked} belongs to another account.</p>
  : <p>{decision}</p>}`,
          `@if (blocked) {
  <p>{{ blocked }} belongs to another account.</p>
} @else {
  <p>{{ decision }}</p>
}`,
          'blocked',
        ),
      };
    }
    case 'conversation-recovery': {
      const restore = example(`${chat}.restoreConversation(snapshot, {
  expectedRevision: ${chat}.recovery${react ? '' : '()'}.revision,
});`);
      return {
        prompt: restore,
        restore,
        validate: example(
          `const [call] = pending.toolCalls;
if (
  pending.interrupts.length ||
  pending.toolCalls.length !== 1 ||
  pending.serverRevision !== revision ||
  call.id !== callId ||
  call.name !== 'createReturnLabel' ||
  call.arguments.orderId !== 1041
) throw new Error('Unexpected operation');`,
          'call.id',
          'orderId',
        ),
        resume: example(
          `${chat}.resumeConversationRecovery({
  batchId: pending.id,
  outcomes: [receipt
    ? { toolCallId, status: 'result', value: receipt }
    : { toolCallId, status: 'unavailable' }
  ],
});`,
          'outcomes:',
          'unavailable',
        ),
        render: template(
          react,
          `<p>Label: {labelId ?? 'Unknown'}</p>`,
          `<p>Label: {{ labelId ?? 'Unknown' }}</p>`,
        ),
      };
    }
    case 'expose-markdown': {
      const markdown = `const markdown = exposeMarkdown({
  citations: true,
  caret: true,
});`;
      const children = `Returns are accepted within **30 days**
with a receipt.[^policy]

[^policy]: Return policy https://example.com/returns`;
      return {
        ...scripted,
        prompt: example(markdown),
        component: example(markdown, 'exposeMarkdown'),
        parse: example(
          `const definition = markdownComponent({
  citations: true,
});
const children = definition.props?.['children'];
if (s.isHashbrownType(children)) {
  const props = s.streaming.object(
    definition.name, { children },
  );
}`,
          'streaming.object',
          'definition.name',
        ),
        marker: example(children, 'with a receipt', undefined, 'markdown'),
        definition: example(children, 'https:', undefined, 'markdown'),
        render: template(
          react,
          `const Markdown = markdown.component;
return <Markdown>{children}</Markdown>;`,
          `<ng-container
  [ngComponentOutlet]="markdown.component"
  [ngComponentOutletInjector]="rendererInjector"
  [ngComponentOutletInputs]="{ children }"
/>`,
          'children',
        ),
      };
    }
    case 'sources-attribution': {
      const turn = `const turn = groupTurns(messages).at(-1);
if (!turn) return;

const sources = collectTurnSources(turn);
const credits = collectTurnAttributions(turn);`;
      return {
        state: example(turn),
        citation: example(
          turn,
          'collectTurnSources',
          'collectTurnAttributions',
        ),
        response: example(
          `const metadata = {
  sources: [policy, carrier],
  attribution: [returns, shipping],
};`,
          'sources',
          'attribution',
        ),
        render: template(
          react,
          `{credits.map(({ assistantMessageId, attribution }, i) =>
  assistantMessageId === answer.id && (
    <span key={i}>{attribution.html}</span>
  )
)}`,
          `@for (credit of credits; track $index) {
  @if (credit.assistantMessageId === answer.id) {
    <span>{{ credit.attribution.html }}</span>
  }
}`,
          'answer.id',
        ),
      };
    }
    case 'provider-code-execution':
      return {
        call: example(
          `const call = turn.assistants
  .flatMap(reply => reply.serverToolCalls ?? [])
  .find(call =>
    call.kind === 'provider' &&
    call.builtin === 'code_execution'
  );`,
          'call.kind',
          'call.builtin',
        ),
        execute: example(
          `if (record(call.args) &&
    typeof call.args.code === 'string') {
  const code = call.args.code;
}`,
          'const code',
        ),
        response: example(
          `if (record(item) &&
    item.type === 'code_interpreter_call' &&
    item.id === call.toolCallId &&
    Array.isArray(item.outputs)) {
  const logs = item.outputs.find(
    output => output.type === 'logs',
  );
}`,
          'const logs',
          'output.type',
        ),
        citation: example(
          `const file = collectTurnSources(turn).find(
  source => source.kind === 'file' &&
    source.containerId === result.containerId &&
    citations.some(c => c.sourceId === source.id),
);`,
          'source.containerId',
          'citations',
        ),
        render: template(
          react,
          `{file && (
  <footer>{file.title} · {file.fileId}</footer>
)}`,
          `@if (file) {
  <footer>{{ file.title }} · {{ file.fileId }}</footer>
}`,
          'fileId',
        ),
      };
    default:
      return {};
  }
}
