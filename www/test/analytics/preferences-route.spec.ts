import { expect, test } from 'vitest';
import { GET, POST } from '../../src/app/privacy/analytics/route';

const origin = 'https://hashbrown.dev';
const path = '/privacy/analytics';
const preference = 'site_analytics_opt_out=1';

test('the preference page loads without scripts, tracking or changing any preference', async () => {
  const response = GET(new Request(origin + path + '?exclude=1'));
  const body = await response.text();

  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(body).not.toMatch(/<script|<iframe|<img/i);
  expect(body).toContain('Exclude this browser');
});

test('an explicit choice covers the production apex and www and can be removed independently', async () => {
  const host = 'https://www.hashbrown.dev';
  const save = POST(
    new Request(host + path + '?exclude=1', {
      method: 'POST',
      headers: { origin: host },
    }),
  );
  const cookie = save.headers.get('set-cookie');
  const page = GET(
    new Request(origin + path, {
      headers: { cookie: 'other=1; ' + preference },
    }),
  );
  const clear = POST(
    new Request(origin + path + '?exclude=0', {
      method: 'POST',
      headers: { origin },
    }),
  );

  expect(save.status).toBe(303);
  expect(save.headers.get('location')).toBe(path);
  expect(cookie).toContain(preference);
  for (const part of [
    'Domain=hashbrown.dev',
    'Path=/',
    'Secure',
    'SameSite=Lax',
    'Max-Age=34560000',
  ]) {
    expect(cookie).toContain(part);
  }
  expect(cookie).not.toContain('HttpOnly');
  expect(await page.text()).toContain('This browser is excluded');
  expect(clear.headers.get('set-cookie')).toMatch(
    /^site_analytics_opt_out=.*Max-Age=0/,
  );
});

test('a preview cannot change the production cookie and malformed or cross-site submissions are ignored', () => {
  const preview = 'https://preview.hashbrown.dev';
  const save = POST(
    new Request(preview + path + '?exclude=1', {
      method: 'POST',
      headers: { origin: preview },
    }),
  );

  expect(save.headers.get('set-cookie')).not.toContain('Domain=');
  for (const [query, from] of [
    ['?exclude=0', 'https://other.example'],
    ['?exclude=1', ''],
    ['?exclude=invalid', origin],
  ] as const) {
    const response = POST(
      new Request(origin + path + query, {
        method: 'POST',
        headers: { origin: from },
      }),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.headers.get('set-cookie')).toBeNull();
  }
});
