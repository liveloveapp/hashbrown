import { expect, test, vi } from 'vitest';
import { POST } from '../../src/app/%5F/chat/route';

test.each([
  [undefined, undefined, 'gpt-6-luna'],
  ['gpt-5-nano', undefined, 'gpt-6-luna'],
  ['gpt-5-nano-2025-08-07', undefined, 'gpt-6-luna'],
  ['gpt-5-nano', 'https://api.openai.com/v1', 'gpt-6-luna'],
  ['gpt-6-sol', undefined, 'gpt-6-sol'],
  ['gpt-5-nano', 'https://gateway.test/v1', 'gpt-5-nano'],
])(
  'site search selects a supported Responses model for %s at %s',
  async (configured, baseURL, model) => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_BASE_URL', baseURL);
    vi.stubEnv('OPENAI_MODEL', configured);
    const completed = {
      type: 'response.completed',
      sequence_number: 0,
      response: { status: 'completed', output: [] },
    };
    const provider = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          `event: response.completed\ndata: ${JSON.stringify(completed)}\n\n`,
          { headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
    const request = new Request('https://hashbrown.dev/_/chat', {
      method: 'POST',
      body: JSON.stringify({
        threadId: 'search',
        runId: 'run',
        messages: [{ id: 'query', role: 'user', content: 'useUiChat React' }],
        tools: [],
        context: [],
        state: {},
        forwardedProps: {},
      }),
    });

    const response = await POST(request);
    const stream = await response.text();
    const body = JSON.parse(String(provider.mock.calls[0]?.[1]?.body));

    expect(body).not.toHaveProperty('reasoning_effort');
    expect(body).toMatchObject({
      model,
      reasoning: { effort: 'low' },
      stream: true,
    });
    expect(stream).not.toContain('RUN_ERROR');
    expect(stream).toContain('RUN_FINISHED');
  },
);
