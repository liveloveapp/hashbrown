import { expect, test, vi } from 'vitest';

vi.mock('posthog-js', () => ({ default: { init: vi.fn() } }));

async function load(
  host: string,
  token: string,
  captureLocal?: string,
  getItem: (key: string) => string | null = () => null,
  cookie = '',
) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_TOKEN', token);
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL', captureLocal ?? '');
  const disarm = vi.fn();
  vi.stubGlobal('document', { cookie });
  vi.stubGlobal('window', {
    location: { host },
    localStorage: { getItem },
    __hashbrownPreAnalytics: { disarm },
  });
  const init = vi.mocked((await import('posthog-js')).default.init);
  init.mockClear();
  const mod = await import('../../instrumentation-client');
  return {
    init,
    disarm,
    options: mod.POSTHOG_INIT_OPTIONS,
    stripUrlQuery: mod.POSTHOG_INIT_OPTIONS.before_send,
  };
}

test('POSTHOG_INIT_OPTIONS equals the pinned object', async () => {
  const { options, stripUrlQuery } = await load('hashbrown.dev', 'tok');

  expect(options).toEqual({
    api_host: '/_/ingest',
    ui_host: 'https://us.posthog.com',
    defaults: '2026-01-30',
    capture_pageview: 'history_change',
    capture_pageleave: 'if_capture_pageview',
    autocapture: true,
    capture_performance: { web_vitals: true },
    person_profiles: 'identified_only',
    respect_dnt: true,
    disable_session_recording: true,
    advanced_disable_flags: true,
    disable_capture_url_hashes: true,
    mask_all_element_attributes: true,
    mask_all_text: true,
    mask_personal_data_properties: true,
    disable_surveys: true,
    before_send: stripUrlQuery,
  });
});

test("capture_pageview is the literal 'history_change'", async () => {
  const { options } = await load('hashbrown.dev', 'tok');

  expect(options.capture_pageview).toBe('history_change');
});

test('init runs with a token on a production host and on localhost only with capture-local', async () => {
  const production = await load('hashbrown.dev', 'tok');
  const prodCalls = production.init.mock.calls.length;
  const prodArgs = production.init.mock.calls[0];
  const localDefault = await load('localhost:3000', 'tok');
  const localDefaultCalls = localDefault.init.mock.calls.length;
  const localOptIn = await load('localhost:3000', 'tok', 'true');

  expect(prodCalls).toBe(1);
  expect(prodArgs).toEqual(['tok', production.options]);
  expect(localDefaultCalls).toBe(0);
  expect(localOptIn.init).toHaveBeenCalledWith('tok', localOptIn.options);
});

test('disarm runs once, after init, and also when there is no token', async () => {
  const withToken = await load('hashbrown.dev', 'tok');
  const withTokenOrder = [
    withToken.init.mock.invocationCallOrder[0],
    withToken.disarm.mock.invocationCallOrder[0],
  ];
  const noToken = await load('hashbrown.dev', '');

  expect(withToken.disarm).toHaveBeenCalledTimes(1);
  expect(withTokenOrder[1]).toBeGreaterThan(withTokenOrder[0]);
  expect(noToken.init).not.toHaveBeenCalled();
  expect(noToken.disarm).toHaveBeenCalledTimes(1);
});

test('privacy requests override production and local SDK initialization', async () => {
  vi.stubGlobal('navigator', { globalPrivacyControl: true });
  const production = await load('hashbrown.dev', 'tok');

  expect(production.init).not.toHaveBeenCalled();
  expect(production.disarm).toHaveBeenCalledOnce();
  vi.stubGlobal('navigator', { doNotTrack: '1' });
  const local = await load('localhost:3000', 'tok', 'true');
  expect(local.init).not.toHaveBeenCalled();
});

test('a stored project opt-out prevents SDK initialization and disarms the beacon', async () => {
  const host = 'hashbrown.dev';
  const token = 'phc_test';
  const key = '__ph_opt_in_out_phc_test';
  const getItem = (name: string) => (name === key ? '0' : null);

  const local = await load(host, token, undefined, getItem);
  expect(local.init).not.toHaveBeenCalled();
  expect(local.disarm).toHaveBeenCalledOnce();
  const cookie = await load(
    host,
    token,
    undefined,
    undefined,
    'a=1; ' + key + '=0',
  );
  expect(cookie.init).not.toHaveBeenCalled();
  expect(cookie.disarm).toHaveBeenCalledOnce();

  const other = await load(host, 'phc_other', undefined, getItem, key + '=0');
  expect(other.init).toHaveBeenCalledOnce();
});

test('the site preference blocks initialization and drops events if set later', async () => {
  const host = 'hashbrown.dev';
  const cookie = 'a=1; site_analytics_opt_out=1; b=2';
  const event = { event: '$pageview', properties: {}, uuid: 'example' };

  const blocked = await load(host, 'phc_any', undefined, undefined, cookie);

  expect(blocked.init).not.toHaveBeenCalled();
  expect(blocked.disarm).toHaveBeenCalledOnce();

  const allowed = await load(
    host,
    'phc_other',
    undefined,
    undefined,
    'other_site_analytics_opt_out=1; site_analytics_opt_out=10',
  );
  expect(allowed.init).toHaveBeenCalledOnce();
  expect(allowed.options.before_send(event)).not.toBeNull();

  document.cookie = cookie;
  expect(allowed.options.before_send(event)).toBeNull();
});

test('SDK initialization fails closed if the opt-out store is inaccessible', async () => {
  const result = await load('hashbrown.dev', 'phc_test', undefined, () => {
    throw new Error('Storage blocked');
  });

  expect(result.init).not.toHaveBeenCalled();
  expect(result.disarm).toHaveBeenCalledOnce();
});

test('SDK capture strips query and hash and labels production events', async () => {
  const { stripUrlQuery } = await load('hashbrown.dev', 'tok');
  const event = {
    uuid: 'u',
    event: '$pageview',
    properties: {
      $current_url: 'https://hashbrown.dev/docs?utm=x#y',
      $referrer: 'https://example.com/a?b=c#d',
      $pathname: '/docs',
    },
    $set_once: {
      $initial_current_url: 'https://hashbrown.dev/?utm=x#y',
      $initial_referrer: 'https://example.com/?q=1',
      $initial_os: 'Mac',
    },
  };

  const stripped = stripUrlQuery(event);

  expect(stripped).toEqual({
    uuid: 'u',
    event: '$pageview',
    properties: {
      project: 'hashbrown',
      schema_version: 2,
      environment: 'production',
      $current_url: 'https://hashbrown.dev/docs',
      $referrer: 'https://example.com/a',
      $pathname: '/docs',
    },
    $set_once: {
      $initial_current_url: 'https://hashbrown.dev/',
      $initial_referrer: 'https://example.com/',
      $initial_os: 'Mac',
    },
  });
  expect(event.properties.$current_url).toContain('?utm=x');
  expect(stripUrlQuery(null)).toBeNull();
});
