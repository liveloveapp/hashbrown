import { expect, test } from 'vitest';
import { POST } from '../../src/app/%5F/quickstart/route';
const receipt = 'f'.repeat(64);

function send(origin: string, body: string) {
  return POST(
    new Request('https://hashbrown.dev/_/quickstart', {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/x-www-form-urlencoded',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-dest': 'document',
        'content-length': String(body.length),
      },
      body,
    }),
  );
}

test.each(['angular', 'react'])(
  '%s accepts only a digest via a local form and forwards to the next lesson',
  async (sdk) => {
    const response = await send(
      'http://localhost:4200',
      `receipt=${sdk}.${receipt}`,
    );

    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('content-security-policy')).toContain(
      "frame-ancestors 'none'",
    );
    expect(html).toContain(`/docs/${sdk}/concept/ai-basics`);
    expect(html).toContain(receipt);
    expect(html).not.toMatch(/ai-basics[?#]/);
  },
);

test('remote sites, invalid inputs, extra fields and unknown frameworks are rejected', async () => {
  const local = 'http://127.0.0.1:5173';
  const valid = 'receipt=react.' + receipt;
  const responses = await Promise.all([
    send('https://localhost.example', valid),
    send('null', valid),
    send(local, valid + '&prompt=private'),
    send(local, 'receipt=react.raw-id'),
    send(local, 'receipt=other.' + receipt),
  ]);

  expect(responses.every((r) => r.status >= 400)).toBe(true);
});
