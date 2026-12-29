import { expect, test, vi } from 'vitest';
import {
  analyticsEnvironment,
  beforeSend,
} from '../../src/lib/analytics/privacy';

test('only the site and explicit loopback hosts are eligible for analytics', () => {
  expect(analyticsEnvironment('www.hashbrown.dev')).toBe('production');
  expect(analyticsEnvironment('localhost:3000')).toBe('local');
  expect(analyticsEnvironment('[::1]:3000')).toBe('local');
  for (const host of [
    undefined,
    '',
    'hashbrown.dev.example',
    'hashbrown.dev:8888',
    '[::1].example',
  ]) {
    expect(analyticsEnvironment(host)).toBeUndefined();
  }
});

test('sanitize a complete SDK payload without mutating browser or person properties', () => {
  vi.stubGlobal('window', { location: { host: 'hashbrown.dev' } });
  const url = 'https://hashbrown.dev/docs?token=secret#secret';
  const event = {
    event: '$pageview',
    uuid: 'example',
    properties: {
      $current_url: url,
      $session_entry_url: url,
      $referrer: url,
      source_page: '/docs?secret#secret',
      destination_url: 'mailto:secret@example.org',
      $web_vitals_FCP_event: { navigationURL: url, entries: [{ name: url }] },
      $elements: [{ attr__href: url }],
      $external_click_url: url,
      $set: { $initial_referrer: url },
      $session_entry_gclid: 'secret',
      utm_source: 'github',
      utm_medium: 'link',
      utm_campaign: 'release-1',
      utm_term: 'secret',
      fbclid: 'secret',
      email: 'secret',
      project: 'wrong',
      environment: 'wrong',
      surface: 'docs',
    },
    $set: { $referrer: url, $initial_fbclid: 'secret' },
    $set_once: {
      $initial_current_url: url,
      $initial_utm_source: 'secret@example.org',
    },
  };
  try {
    const result = beforeSend(event);
    expect(result?.properties).toMatchObject({
      project: 'hashbrown',
      environment: 'production',
      schema_version: 2,
      $current_url: 'https://hashbrown.dev/docs',
      source_page: '/docs',
      surface: 'docs',
      utm_source: 'github',
      utm_medium: 'link',
      utm_campaign: 'release-1',
    });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(event.properties.$elements[0]?.attr__href).toBe(url);
    expect(event.$set_once.$initial_current_url).toBe(url);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('recheck privacy signals at delivery even after SDK initialization', () => {
  const event = { event: '$pageview', properties: {}, uuid: 'example' };
  vi.stubGlobal('window', { location: { host: 'hashbrown.dev' } });
  try {
    expect(beforeSend(null)).toBeNull();
    for (const nav of [
      { doNotTrack: '1' },
      { msDoNotTrack: 'yes' },
      { globalPrivacyControl: true },
    ]) {
      vi.stubGlobal('navigator', nav);
      expect(beforeSend(event)).toBeNull();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
