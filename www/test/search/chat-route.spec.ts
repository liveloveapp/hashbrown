import { expect, test, vi } from 'vitest';
import { POST } from '../../src/app/%5F/chat/route';

test('site search sends low reasoning effort in the Responses API format', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'test-key');
  vi.stubEnv('OPENAI_BASE_URL', 'https://openai.test/v1');
  vi.stubEnv('OPENAI_MODEL', 'gpt-5-nano');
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
  expect(body).toMatchObject({ reasoning: { effort: 'low' }, stream: true });
  expect(stream).not.toContain('RUN_ERROR');
  expect(stream).toContain('RUN_FINISHED');
});
