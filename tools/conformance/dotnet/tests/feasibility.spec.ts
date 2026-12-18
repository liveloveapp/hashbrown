import { once } from 'node:events';
import { createConnection } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { EventSchemas } from '@ag-ui/core/schemas';
import { postRun, runInput, withDotnetFixture } from '../harness/http-fixture';

for (const provider of ['openai', 'azure'] as const) {
  test(`streams real ${provider} SDK output through the .NET AG-UI host`, async () => {
    await withDotnetFixture(provider, async (fixture) => {
      const input = runInput();

      const { response, events } = await postRun(fixture, input);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain(
        'text/event-stream',
      );
      for (const event of events) EventSchemas.parse(event);
      expect(events[0]).toMatchObject({
        type: 'RUN_STARTED',
        runId: input.runId,
        threadId: input.threadId,
        protocolVersion: '1.0',
      });
      expect(
        events
          .filter((event) => event.type === 'TEXT_MESSAGE_CONTENT')
          .map((event) => event.delta)
          .join(''),
      ).toBe('Hello from .NET');
      expect(events.at(-1)).toMatchObject({
        type: 'RUN_FINISHED',
        runId: input.runId,
      });
      expect(fixture.requests).toHaveLength(1);
      expect(fixture.requests[0]).toMatchObject({
        authentication: provider === 'azure' ? 'api-key' : 'bearer',
      });
      expect(fixture.requests[0].path).toMatch(
        provider === 'azure'
          ? /^\/openai\/deployments\/fixture-azure-deployment\/chat\/completions\?api-version=/
          : /^\/v1\/chat\/completions$/,
      );
    });
  });
}

/** Captures the test proxy address without publishing it on the worker fixture. */
function captureModelEndpoint() {
  let endpoint = '';
  const router = {
    register: (target: string) => {
      endpoint = target;
      return { endpoint, apiKey: 'fixture-only', dispose: () => undefined };
    },
    dispose: async () => undefined,
  };

  return { router, url: () => endpoint + '/v1/chat/completions' };
}

test('an interrupted upload cancels the model proxy before parsing and does not block the next request', async () => {
  const { router, url } = captureModelEndpoint();

  await withDotnetFixture(
    'openai',
    async (fixture) => {
      const target = new URL(url());
      const socket = createConnection(Number(target.port), target.hostname);
      const signal = AbortSignal.timeout(5000);
      try {
        const ready = once(socket, 'data', { signal });
        socket.write(
          'POST /v1/chat/completions HTTP/1.1\r\nHost: ' +
            target.host +
            '\r\nContent-Length: 128\r\nExpect: 100-continue\r\n\r\n',
        );
        await ready;
        socket.write('{');
      } finally {
        socket.destroy();
      }
      while (!fixture.upstreamAborted()) await delay(10, undefined, { signal });

      expect(fixture.requests).toHaveLength(0);
      const { response } = await postRun(fixture, runInput());
      expect(response.status).toBe(200);
      expect(fixture.requests).toHaveLength(1);
    },
    '',
    undefined,
    {},
    router,
  );
});

test('the model proxy rejects bodyless probes and surfaces malformed completed model requests to the owning fixture', async () => {
  const { router, url } = captureModelEndpoint();

  const run = withDotnetFixture(
    'openai',
    async (fixture) => {
      const target = url();
      const probe = await fetch(target, { signal: AbortSignal.timeout(2000) });
      const invalid = await fetch(target, {
        method: 'POST',
        body: '{',
        signal: AbortSignal.timeout(2000),
      });

      expect(probe.status).toBe(405);
      expect(invalid.status).toBe(400);
      expect(fixture.requests).toHaveLength(0);
    },
    '',
    undefined,
    {},
    router,
  );

  await expect(run).rejects.toThrow('Invalid model request JSON');
});
