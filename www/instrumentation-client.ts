import posthog, { type PostHogConfig } from 'posthog-js';
import { shouldCaptureAnalytics } from './src/lib/analytics/capture-gate';
import { beforeSend, privacyRequested } from './src/lib/analytics/privacy';
import type {} from './src/lib/analytics/pre-analytics-beacon';

const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN?.trim();
const captureLocal = process.env.NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL === 'true';
const browserHost =
  typeof window === 'undefined' ? undefined : window.location.host;

/**
 * Every option is stated, including ones that match a posthog-js default.
 *
 * PostHog decides a bounce with
 *   NOT (page_screen_count >= 2 OR has_autocapture OR session_duration >= 10s)
 * and `capture_pageview: true` stops the History API monitor from starting, so
 * soft navigations would emit no $pageview. `'history_change'` is the literal
 * posthog-js compares against.
 *
 * `defaults` is a version pin whose meaning changes when it is bumped. Writing
 * the values it implies down next to it turns the next bump into a decision
 * instead of a silent behaviour change. The spec asserts this whole object with
 * `toEqual`, so a changed, removed, or added key fails the suite.
 *
 * `disable_surveys` is set because posthog-js downloads the surveys extension
 * whenever the remote config arrives, whatever its value; only this client flag
 * is checked before that load.
 */
export const POSTHOG_INIT_OPTIONS = {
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
  // The site uses no flags. Flag requests bypass the event redaction hook.
  advanced_disable_flags: true,
  disable_capture_url_hashes: true,
  mask_all_element_attributes: true,
  mask_all_text: true,
  mask_personal_data_properties: true,
  disable_surveys: true,
  before_send: beforeSend,
} satisfies Partial<PostHogConfig>;

if (
  token &&
  shouldCaptureAnalytics({ token, captureLocal, host: browserHost }) &&
  !privacyRequested(token)
) {
  posthog.init(token, POSTHOG_INIT_OPTIONS);
}

// Stand down the pre-analytics exit beacon inlined by app/layout.tsx. After
// init, posthog-js owns the session and flushes its own events on unload; when
// the gate above declines, PostHog never runs here and neither should the
// beacon. Either way the two must never both report one visit.
if (typeof window !== 'undefined') window.__hashbrownPreAnalytics?.disarm();
