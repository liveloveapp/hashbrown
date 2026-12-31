import { type AGUIEvent, EventType } from '@ag-ui/core';
import { EventSchemas } from '@ag-ui/core/schemas';
import { ThinkingLevel } from '@google/genai';
import { HashbrownAnthropic } from '@hashbrownai/anthropic';
import { HashbrownGoogle } from '@hashbrownai/google';
import { HashbrownOpenAI } from '@hashbrownai/openai';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChatRuntime, s, type TransportRequest } from '@hashbrownai/core';
import { setTimeout as delay } from 'node:timers/promises';

const models = [
  'gpt-6-luna',
  'gpt-6.3-astra',
  'claude-haiku-5-5',
  'gemini-4-hydrogen',
] as const;
type Model = (typeof models)[number];
const schema = {
  type: 'object',
  properties: { code: { type: 'string' } },
  required: ['code'],
  additionalProperties: false,
};
/** Fail before sending requests when a selected provider has no key. */
function key(model: Model) {
  const name =
    model === 'gemini-4-hydrogen'
      ? 'GOOGLE_API_KEY'
      : model === 'claude-haiku-5-5'
        ? 'ANTHROPIC_API_KEY'
        : 'OPENAI_API_KEY';
  const value = process.env[name];
  assert.ok(value, 'Missing ' + name);
  return value;
}

/** Streams one paid request through the adapter and validates each AG-UI event. */
async function run(
  model: Model,
  turn: 'reason' | 'schema' | 'lookup' | 'answer',
  input: TransportRequest['input'],
) {
  const common = {
    model,
    input,
    apiKey: key(model),
    signal: AbortSignal.timeout(120_000),
  };
  const stream =
    model === 'gemini-4-hydrogen'
      ? HashbrownGoogle.stream.text({
          ...common,
          transformRequestOptions: (request) => ({
            ...request,
            config: {
              ...request.config,
              maxOutputTokens: 4096,
              thinkingConfig: {
                thinkingLevel:
                  turn === 'reason' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
                includeThoughts: true,
              },
            },
          }),
        })
      : model === 'claude-haiku-5-5'
        ? HashbrownAnthropic.stream.text({
            ...common,
            transformRequestOptions: (request) => ({
              ...request,
              max_tokens: 4096,
              thinking: { type: 'adaptive', display: 'summarized' },
              output_config: {
                ...request.output_config,
                effort: turn === 'reason' ? 'high' : 'low',
              },
            }),
          })
        : HashbrownOpenAI.stream.text({
            ...common,
            reasoning: { effort: turn === 'reason' ? 'high' : 'low' },
            transformRequestOptions: (request) => ({
              ...request,
              max_output_tokens: turn === 'reason' ? 2500 : 1200,
            }),
          });
  const events = await Array.fromAsync(stream, (event) =>
    EventSchemas.parse(event),
  );
  const end = events.at(-1);
  if (end?.type === EventType.RUN_ERROR) {
    // Provider errors may echo credentials or user account identifiers.
    assert.fail(
      /spend limit|quota/i.test(end.message)
        ? 'Provider quota or spend limit reached'
        : 'Provider returned RUN_ERROR during ' + turn,
    );
  }
  const types = events.map((e) => e.type);
  console.log(
    model,
    turn,
    JSON.stringify({
      types: [...new Set(types)],
      chunks: types.filter((t) => t === EventType.TEXT_MESSAGE_CONTENT).length,
      usage: end?.type === EventType.RUN_FINISHED ? end.usage : undefined,
    }),
  );
  assert.equal(events[0]?.type, EventType.RUN_STARTED);
  assert.ok(!types.includes(EventType.RUN_ERROR));
  assert.equal(end?.type, EventType.RUN_FINISHED);
  return events;
}

/** Builds a fresh, synthetic request without application tools. */
function prompt(
  model: Model,
  content: string,
  structured = false,
): TransportRequest['input'] {
  return {
    threadId: model,
    runId: model + (structured ? '-schema' : '-reason'),
    messages: [{ id: 'user', role: 'user', content }],
    tools: [],
    context: [],
    state: {},
    forwardedProps: structured ? { hashbrown: { responseSchema: schema } } : {},
  };
}

/** Reassembles streamed text between the canonical start and end markers. */
function answer(events: AGUIEvent[]) {
  const types = events.map((e) => e.type);
  const start = types.indexOf(EventType.TEXT_MESSAGE_START);
  const end = types.indexOf(EventType.TEXT_MESSAGE_END);
  assert.ok(start >= 0 && end > start);
  return events
    .slice(start + 1, end)
    .flatMap((e) =>
      e.type === EventType.TEXT_MESSAGE_CONTENT ? [e.delta] : [],
    )
    .join('');
}

if (process.env['HASHBROWN_LIVE_TESTS'] !== '1')
  throw new Error('Set HASHBROWN_LIVE_TESTS=1 to run paid provider checks');

const selected = process.env['HASHBROWN_LIVE_MODEL'];
const targets = models.filter((model) => !selected || model === selected);
assert.ok(targets.length, 'Unknown HASHBROWN_LIVE_MODEL');
for (const model of targets) key(model);
for (const model of targets) {
  test(model + ' streams reasoning and text', async () => {
    const input = prompt(
      model,
      'Assign A=1 through Z=26. For each of alpha, beta, gamma, delta and omega, sum the letters and multiply by word length. Which two products are 190 and 112? Give the two words, their sums and products in two complete sentences, one for each word.',
    );

    const events = await run(model, 'reason', input);

    const text = answer(events);
    assert.match(text, /alpha/i);
    assert.match(text, /beta/i);
    const types = events.map((e) => e.type);
    assert.ok(
      types.filter((t) => t === EventType.TEXT_MESSAGE_CONTENT).length > 1,
    );
    assert.ok(types.includes(EventType.REASONING_MESSAGE_START));
    assert.ok(types.includes(EventType.REASONING_MESSAGE_END));
    assert.ok(
      events.some(
        (e) =>
          (e.type === EventType.REASONING_MESSAGE_CONTENT && e.delta) ||
          (e.type === EventType.REASONING_ENCRYPTED_VALUE && e.encryptedValue),
      ),
    );
  });

  test(model + ' returns structured output', async () => {
    const input = prompt(
      model,
      'Return the code RIVER-72 in the requested JSON object.',
      true,
    );

    const events = await run(model, 'schema', input);

    assert.deepEqual(JSON.parse(answer(events)), { code: 'RIVER-72' });
  });

  test(model + ' calls a tool and consumes its result', async () => {
    const calls: string[] = [];
    const turns: AGUIEvent[][] = [];
    const runtime = createChatRuntime({
      system: 'Use the requested tool exactly once and then report its result.',
      debounce: 0,
      retries: 0,
      tools: [
        {
          name: 'lookup',
          description: 'Look up the secret label for a code.',
          schema: s.object('lookup input', { code: s.string('code') }),
          handler: async ({ code }: { code: string }) => {
            calls.push(code);
            return { label: 'violet-913' };
          },
        },
      ],
      transport: {
        name: 'live-provider',
        send: async ({ input }) => {
          assert.ok(turns.length < 2, 'Unexpected additional provider request');
          const events = await run(
            model,
            turns.length ? 'answer' : 'lookup',
            input,
          );
          turns.push(events);
          return {
            events: (async function* () {
              yield* events;
            })(),
          };
        },
      },
    });
    const teardown = runtime.start();

    try {
      await delay(0);
      runtime.sendMessage({
        role: 'user',
        content:
          'Use lookup with code RIVER-72. Then reply with the exact secret label from the tool.',
      });
      const deadline = AbortSignal.timeout(250_000);
      while (runtime.isLoading())
        await delay(25, undefined, { signal: deadline });

      assert.ifError(runtime.error());
      assert.deepEqual(calls, ['RIVER-72']);
      assert.equal(turns.length, 2);
      assert.ok(turns[0].some((e) => e.type === EventType.TOOL_CALL_END));
      assert.match(answer(turns[1]), /violet-913/i);
    } finally {
      teardown();
    }
  });
}
