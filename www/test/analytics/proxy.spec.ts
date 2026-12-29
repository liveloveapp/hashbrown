import { NextRequest, NextResponse } from 'next/server';
import { expect, test, vi } from 'vitest';
import {
  config,
  matchesProxyPath,
  proxy,
  sendToPostHog,
} from '../../src/proxy';

const matchers = config.matcher.map((m) => new RegExp(`^${m}$`));
const staticMatch = (path: string) => matchers.some((re) => re.test(path));

const included = [
  '/',
  '/privacy',
  '/privacy/analytics-faq',
  '/blog/x',
  '/docs/react/start/quick',
  '/llms.txt',
  '/llms-full.txt',
  '/sitemap.xml',
  '/robots.txt',
  '/my-opengraph-image-guide',
  '/blog/twitter-image-tips',
  '/api',
  '/api/core/chatResource',
  '/other',
  '/blog/og-images',
  '/docs/react/og',
];
const excluded = [
  '/privacy/analytics',
  '/privacy/analytics/',
  '/_/ingest/e',
  '/_/growth/events',
  '/og/docs/react/start/quick',
  '/github-card',
  '/_next/static/chunk.js',
  '/_next/image',
  '/favicon.ico',
  '/opengraph-image',
  '/blog/my-post/opengraph-image',
  '/twitter-image',
  '/whitepapers/overview.pdf',
  '/some/script.js',
];

test('matcher excludes /_ paths, _next, image routes and files with extensions', () => {
  const paths = [...included, ...excluded];

  const fn = paths.map((p) => matchesProxyPath(p));
  const stat = paths.map((p) => staticMatch(p));

  expect(fn).toEqual(paths.map((p) => included.includes(p)));
  expect(stat).toEqual(fn);
});

test('sendToPostHog posts the payload with a timeout signal and swallows failures', async () => {
  const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'phc_test');
  vi.stubGlobal('fetch', fetchMock);

  try {
    await sendToPostHog({
      event: 'marketing:ai_crawler_visit',
      distinctId: 'ai_crawler:gptbot',
      properties: { ai_crawler: 'gptbot', source_page: '/' },
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://us.i.posthog.com/i/v0/e/');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body).api_key).toBe('phc_test');
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

function requestFor(userAgent: string, path = '/docs') {
  return {
    headers: new Headers({ 'user-agent': userAgent }),
    nextUrl: { host: 'hashbrown.dev', pathname: path },
  } as never;
}

test('proxy refuses previews and respects DNT and GPC even with local opt-in', () => {
  const event = { waitUntil: vi.fn() };
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'phc_test');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
  vi.stubGlobal('fetch', vi.fn());

  for (const [host, dnt, gpc] of [
    ['preview.vercel.app', '', ''],
    ['hashbrown.dev', '1', ''],
    ['www.hashbrown.dev', 'yes', ''],
    ['localhost:3000', '', '1'],
  ]) {
    proxy(
      new NextRequest('https://' + host + '/docs', {
        headers: { referer: 'https://chatgpt.com/c/1', dnt, 'sec-gpc': gpc },
      }),
      event as never,
    );
  }

  expect(event.waitUntil).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test('proxy skips the preferences endpoint and requests with a site opt-out', () => {
  const event = { waitUntil: vi.fn() };
  const headers = { referer: 'https://chatgpt.com/c/1' };
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'phc_test');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));

  for (const path of ['/privacy/analytics', '/privacy/analytics/']) {
    proxy(
      new NextRequest('https://hashbrown.dev' + path, { headers }),
      event as never,
    );
  }
  proxy(
    new NextRequest('https://hashbrown.dev/docs', {
      headers: { ...headers, cookie: 'a=b; site_analytics_opt_out=1' },
    }),
    event as never,
  );

  expect(event.waitUntil).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test('proxy without a token returns a response and never calls waitUntil', () => {
  const event = { waitUntil: vi.fn() };
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', '');

  try {
    const response = proxy(requestFor('GPTBot/1.2'), event as never);

    expect(response).toBeInstanceOf(NextResponse);
    expect(event.waitUntil).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

test('proxy labels local opt-ins and respects a stored opt-out', () => {
  const event = { waitUntil: vi.fn() };
  const send = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', send);
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'phc_test');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', 'true');
  const headers = { referer: 'https://chatgpt.com/c/1' };

  proxy(
    new NextRequest('https://hashbrown.dev/', {
      headers: { ...headers, cookie: '__ph_opt_in_out_phc_test=0' },
    }),
    event as never,
  );
  proxy(
    new NextRequest('http://localhost:3000/docs?x=sensitive', { headers }),
    event as never,
  );

  expect(send).toHaveBeenCalledOnce();
  expect(JSON.parse(send.mock.calls[0][1].body).properties).toMatchObject({
    environment: 'local',
    project: 'hashbrown',
    schema_version: 2,
    source_page: '/docs',
  });
});

test('proxy registers one waitUntil for a crawler and returns before it resolves', () => {
  const event = { waitUntil: vi.fn() };
  const fetchMock = vi.fn().mockReturnValue(new Promise(() => undefined));
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', 'phc_test');
  vi.stubGlobal('fetch', fetchMock);

  try {
    const response = proxy(
      requestFor('Mozilla/5.0 (compatible; ClaudeBot/1.0)', '/unique-path'),
      event as never,
    );

    expect(response).toBeInstanceOf(NextResponse);
    expect(event.waitUntil).toHaveBeenCalledTimes(1);
    expect(event.waitUntil.mock.calls[0][0]).toBeInstanceOf(Promise);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

test('the old mixed-case launch slug redirects once and retains campaign parameters', () => {
  const old = new NextRequest(
    'https://hashbrown.dev/blog/2025-06-25-Hashbrown-launch?utm_source=community',
  );
  const event = { waitUntil: vi.fn() } as never;

  const response = proxy(old, event);
  const target = response.headers.get('location');

  expect(response.status).toBe(308);
  expect(target).toBe(
    'https://hashbrown.dev/blog/2025-06-25-hashbrown-launch?utm_source=community',
  );
  expect(
    proxy(new NextRequest(String(target)), event).headers.has('location'),
  ).toBe(false);
});
