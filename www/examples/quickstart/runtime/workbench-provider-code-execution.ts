import { type AGUIEvent, EventType } from '@ag-ui/core';
import { type Chat, collectTurnSources, groupTurns } from '@hashbrownai/core';
import { annotatedAnswer } from './workbench-evidence-chat';
import type { ProviderCodeExecutionResult } from './workbench-evidence-result';
import type { TurnEvidence } from './workbench-result-steps';

export {
  isProviderCodeExecutionResult,
  type ProviderCodeExecutionResult,
} from './workbench-evidence-result';

/** Script the OpenAI adapter's AG-UI wire format. Neither this code nor its output is executed. */
export function providerCodeExecutionBatches(runId: string): AGUIEvent[][] {
  const toolCallId = runId + '-code';
  const parentMessageId = runId + '-assistant';
  const code = [
    'refund = 48 - 6  # price less return shipping',
    'print(f"${refund:.2f}")',
    'with open("refund-1041.csv", "w") as f:',
    '    f.write(f"order,refund\\n1041,{refund:.2f}")',
  ].join('\n');
  const step = {
    v: 1,
    kind: 'provider',
    provider: 'openai',
    builtin: 'code_execution',
    icon: 'run',
    startedAt: Date.now(),
  };
  const item = {
    id: toolCallId,
    type: 'code_interpreter_call',
    status: 'completed',
    code,
    container_id: 'cntr_demo',
    outputs: [{ type: 'logs', logs: '$42.00' }],
  };
  const file = {
    id: parentMessageId + ':cite:0',
    kind: 'file',
    title: 'refund-1041.csv',
    fileId: 'file_1041',
    containerId: item.container_id,
  };
  return [
    [
      {
        type: EventType.TOOL_CALL_START,
        toolCallId,
        parentMessageId,
        toolCallName: 'code_interpreter',
        metadata: {
          openai: { itemId: toolCallId, itemType: 'code_interpreter_call' },
          'b4.step': { ...step, status: 'running', label: 'Running code' },
        },
      },
    ],
    [
      {
        type: EventType.TOOL_CALL_ARGS,
        toolCallId,
        delta: JSON.stringify({ code }),
      },
      { type: EventType.TOOL_CALL_END, toolCallId },
    ],
    [
      {
        type: EventType.TOOL_CALL_RESULT,
        toolCallId,
        messageId: toolCallId + ':result',
        content: JSON.stringify(item),
        metadata: {
          'b4.step': { ...step, status: 'completed', label: 'Ran code' },
        },
      },
    ],
    annotatedAnswer(parentMessageId, 'Refund report for order #1041.', {
      sources: [file],
      citations: [
        {
          sourceId: file.id,
          quote: 'Refund report',
          block: 0,
          start: 0,
          end: 13,
        },
      ],
    }),
  ];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readOutput(call: Chat.ServerToolCall) {
  if (
    call.result?.status !== 'fulfilled' ||
    typeof call.result.value !== 'string'
  )
    return;
  try {
    const item: unknown = JSON.parse(call.result.value);
    if (
      !record(item) ||
      item.type !== 'code_interpreter_call' ||
      item.id !== call.toolCallId ||
      !Array.isArray(item.outputs)
    )
      return;
    const logs: unknown = item.outputs.find(
      (entry) => record(entry) && entry.type === 'logs',
    );
    if (!record(logs) || typeof logs.logs !== 'string') return;
    return { output: logs.logs, containerId: item.container_id };
  } catch {
    return;
  }
}

/** Only provider-owned built-ins supply display data. Match files to the execution container. */
export function providerCodeExecutionResult(
  messages: readonly Chat.AnyMessage[],
): ProviderCodeExecutionResult | undefined {
  const turn = groupTurns(messages).at(-1);
  if (!turn) return;
  const call = turn.assistants
    .flatMap((answer) => answer.serverToolCalls ?? [])
    .find(
      (call) => call.kind === 'provider' && call.builtin === 'code_execution',
    );
  if (!call) return;
  const code =
    record(call.args) && typeof call.args.code === 'string'
      ? call.args.code
      : '';
  const result = readOutput(call);
  const citations = turn.assistants.flatMap((answer) => answer.citations ?? []);
  const file = collectTurnSources(turn).find(
    (source) =>
      source.kind === 'file' &&
      source.containerId === result?.containerId &&
      citations.some(({ sourceId }) => sourceId === source.id),
  );
  return {
    kind: 'provider-code-execution',
    callId: call.toolCallId,
    code,
    ...(result && { output: result.output }),
    ...(result &&
      file?.fileId &&
      file.containerId && {
        file: {
          title: file.title,
          fileId: file.fileId,
          containerId: file.containerId,
        },
      }),
  };
}

/** Separate provider arguments, output and file annotations observed by the SDK. */
export function providerCodeExecutionSteps({
  frames,
  add,
  framework,
}: TurnEvidence) {
  let phase = 0;
  for (const item of frames) {
    const { kind, release } = item.frame;
    if (kind === 'request')
      add(
        item,
        'request',
        'Hashbrown',
        'Requests a refund calculation',
        'The chat consumes scripted Code Interpreter events. No Python runs in the browser.',
      );
    if (release?.kind !== 'provider-code-execution') continue;
    const { callId, code, output, file } = release;
    if (kind === 'parsed') {
      if (phase === 0) {
        add(
          item,
          'call',
          'Hashbrown',
          'Identifies a provider tool',
          'The SDK exposes code_execution as a provider-owned server tool call. No client tool handles it.',
          undefined,
          { label: 'Provider call', data: { callId } },
        );
        phase = 1;
      }
      if (phase === 1 && code) {
        add(
          item,
          'execute',
          'Server',
          'Supplies the code',
          'The provider’s code arrives as a tool argument. The calculation subtracts $6 shipping from $48.',
          undefined,
          { label: 'Code argument', data: code, language: 'text' },
        );
        phase = 2;
      }
      if (phase === 2 && output) {
        add(
          item,
          'response',
          'Hashbrown',
          'Reads the output',
          'The fulfilled tool result contains the provider’s logs, separate from the code argument.',
          undefined,
          { label: 'Provider output', data: { callId, output } },
        );
        phase = 3;
      }
      if (phase === 3 && file) {
        add(
          item,
          'citation',
          'Hashbrown',
          'Matches the file to its container',
          'The answer cites a file. Its container ID matches the execution result.',
          undefined,
          { label: 'File metadata', data: file },
        );
        phase = 4;
      }
    }
    if (kind === 'complete' && file)
      add(
        item,
        'render',
        'Renderer',
        'Displays the refund report',
        framework +
          ' shows the code, output and file identifiers. The file stays in the provider’s container.',
        undefined,
        { label: 'Report', data: release },
      );
  }
}
