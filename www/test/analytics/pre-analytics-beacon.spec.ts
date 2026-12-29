import { expect, test, vi } from 'vitest';
import { shouldCaptureAnalytics } from '../../src/lib/analytics/capture-gate';
import {
  installPreAnalyticsBeacon,
  PRE_ANALYTICS_EVENT,
  PRE_ANALYTICS_GLOBAL,
  preAnalyticsBeaconScript,
} from '../../src/lib/analytics/pre-analytics-beacon';

const CONFIG = { token: 'phc_test', captureLocal: false };

type Listener = () => void;

function eventTarget() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    addEventListener: (type: string, fn: Listener) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(fn));
    },
    removeEventListener: (type: string, fn: Listener) => {
      listeners.get(type)?.delete(fn);
    },
    dispatch: (type: string) => listeners.get(type)?.forEach((fn) => fn()),
  };
}

let win: ReturnType<typeof eventTarget> & Record<string, unknown>;
let doc: ReturnType<typeof eventTarget> & Record<string, unknown>;
let sendBeacon: ReturnType<typeof vi.fn>;

function setup(host: string, pathname = '/', referrer = '') {
  win = Object.assign(eventTarget(), { innerWidth: 1024 });
  doc = Object.assign(eventTarget(), { referrer, visibilityState: 'visible' });
  sendBeacon = vi.fn(() => true);
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('location', { host, pathname, search: '?email=a%40b.c' });
  vi.stubGlobal('navigator', {
    sendBeacon,
    connection: { effectiveType: '4g' },
  });
}

async function sent(call = 0) {
  const [url, blob] = sendBeacon.mock.calls[call] as [string, Blob];
  return { url, type: blob.type, body: JSON.parse(await blob.text()) };
}

test('beacon fires once on pagehide and is disarmed after init', async () => {
  setup('hashbrown.dev', '/docs');
  installPreAnalyticsBeacon(CONFIG);

  win.dispatch('pagehide');
  win.dispatch('pagehide');

  expect(sendBeacon).toHaveBeenCalledTimes(1);
  const { url, type, body } = await sent();
  expect(url).toBe('/_/ingest/i/v0/e/?ip=0&beacon=1');
  expect(type).toBe('application/json');
  expect(body).toMatchObject({
    api_key: 'phc_test',
    event: 'marketing:pre_analytics_exit',
    properties: {
      $process_person_profile: false,
      $lib: 'hashbrown-pre-analytics-beacon',
      project: 'hashbrown',
      schema_version: 2,
      environment: 'production',
      trigger: 'pagehide',
      source_page: '/docs',
      viewport_width: 1024,
      effective_type: '4g',
      referrer_host: null,
    },
  });
  expect(JSON.stringify(body)).not.toContain('a%40b.c');
  expect(typeof body.distinct_id).toBe('string');
  expect(typeof body.timestamp).toBe('string');
  expect(typeof body.properties.elapsed_ms).toBe('number');
});

test('a hidden page sends once with the visibilitychange trigger', async () => {
  setup('hashbrown.dev', '/docs');
  installPreAnalyticsBeacon(CONFIG);

  doc.dispatch('visibilitychange');
  doc.visibilityState = 'hidden';
  doc.dispatch('visibilitychange');
  win.dispatch('pagehide');

  expect(sendBeacon).toHaveBeenCalledTimes(1);
  expect((await sent()).body.properties.trigger).toBe('visibilitychange');
});

test('disarm stops the beacon from sending', () => {
  setup('hashbrown.dev', '/docs');
  installPreAnalyticsBeacon(CONFIG);
  const handle = win.__hashbrownPreAnalytics as { disarm(): void };

  handle.disarm();
  win.dispatch('pagehide');

  expect(sendBeacon).not.toHaveBeenCalled();
});

test('installs nothing without a token or on local hosts without capture-local', () => {
  setup('hashbrown.dev', '/docs');
  installPreAnalyticsBeacon({ ...CONFIG, token: '' });
  const noToken = win.__hashbrownPreAnalytics;
  setup('localhost:3000');
  installPreAnalyticsBeacon(CONFIG);
  const local = win.__hashbrownPreAnalytics;
  setup('localhost:3000');
  installPreAnalyticsBeacon({ ...CONFIG, captureLocal: true });

  expect(noToken).toBeUndefined();
  expect(local).toBeUndefined();
  expect(win.__hashbrownPreAnalytics).toBeDefined();
});

test('the shipped script string is self-contained and its event matches the constant', async () => {
  setup('hashbrown.dev', '/docs');
  const script = preAnalyticsBeaconScript(CONFIG);

  new Function(script)();
  win.dispatch('pagehide');

  expect(PRE_ANALYTICS_EVENT).toBe('marketing:pre_analytics_exit');
  expect((await sent()).body.event).toBe(PRE_ANALYTICS_EVENT);
});

test('beacon script escapes < as \\u003c', () => {
  const script = preAnalyticsBeaconScript({
    token: '</script><script>alert(1)</script>',
    captureLocal: false,
  });

  expect(script).not.toContain('</script>');
  expect(script).toContain('\\u003c/script>');
});

test('the inline beacon and SDK agree on the production allowlist', () => {
  const hosts = [
    'localhost',
    'localhost:3000',
    '127.0.0.1',
    '[::1]:3000',
    '::1',
    'www.localhost:3000',
    'hashbrown.dev',
    'www.hashbrown.dev',
    'hashbrown.dev.evil',
    'preview-x.vercel.app',
  ];

  const armed = hosts.map((host) => {
    setup(host);
    installPreAnalyticsBeacon(CONFIG);
    return win.__hashbrownPreAnalytics !== undefined;
  });

  expect(armed).toEqual(
    hosts.map((host) => shouldCaptureAnalytics({ ...CONFIG, host })),
  );
});

test('the inline beacon respects privacy preferences before arming and before sending', () => {
  const script = preAnalyticsBeaconScript(CONFIG);
  for (const signal of [
    { doNotTrack: '1' },
    { msDoNotTrack: 'yes' },
    { globalPrivacyControl: true },
  ]) {
    setup('hashbrown.dev');
    Object.assign(navigator, signal);
    new Function(script)();
    expect(win.__hashbrownPreAnalytics).toBeUndefined();
  }

  setup('hashbrown.dev');
  new Function(script)();
  win.doNotTrack = 'yes';
  win.dispatch('pagehide');

  expect(sendBeacon).not.toHaveBeenCalled();
});

test('the inline beacon respects the site opt-out before arming and on exit', () => {
  const script = preAnalyticsBeaconScript(CONFIG);
  const cookie = 'a=b; site_analytics_opt_out=1';
  setup('hashbrown.dev');
  doc.cookie = cookie;

  new Function(script)();

  expect(win.__hashbrownPreAnalytics).toBeUndefined();
  setup('hashbrown.dev');
  new Function(script)();
  expect(win.__hashbrownPreAnalytics).toBeDefined();
  doc.cookie = cookie;
  win.dispatch('pagehide');
  expect(sendBeacon).not.toHaveBeenCalled();
});

test('the early beacon honors an existing PostHog opt-out', () => {
  const script = preAnalyticsBeaconScript(CONFIG);
  setup('hashbrown.dev');
  doc.cookie = 'a=b; __ph_opt_in_out_phc_test=0';
  new Function(script)();
  expect(win.__hashbrownPreAnalytics).toBeUndefined();

  setup('hashbrown.dev');
  win.localStorage = {
    getItem: (key: string) => (key === '__ph_opt_in_out_phc_test' ? '0' : null),
  };
  new Function(script)();
  expect(win.__hashbrownPreAnalytics).toBeUndefined();
});

test('local opt-in labels early exits as local and cannot enable previews', async () => {
  const script = preAnalyticsBeaconScript({ ...CONFIG, captureLocal: true });
  setup('preview.vercel.app');
  new Function(script)();
  expect(win.__hashbrownPreAnalytics).toBeUndefined();

  setup('localhost:3000');
  new Function(script)();
  win.dispatch('pagehide');

  expect((await sent()).body.properties.environment).toBe('local');
});

test('the beacon publishes its disarm handle under PRE_ANALYTICS_GLOBAL', () => {
  setup('hashbrown.dev');

  installPreAnalyticsBeacon(CONFIG);

  expect(PRE_ANALYTICS_GLOBAL).toBe('__hashbrownPreAnalytics');
  expect(typeof (win[PRE_ANALYTICS_GLOBAL] as { disarm: unknown }).disarm).toBe(
    'function',
  );
});
