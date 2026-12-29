import type { BeforeSendFn, CaptureResult } from 'posthog-js';

/** Exact website hosts only. Local capture also requires an explicit opt-in. */
export function analyticsEnvironment(host?: string) {
  const value = host?.toLowerCase();
  if (value === 'hashbrown.dev' || value === 'www.hashbrown.dev')
    return 'production';
  if (
    value &&
    /^(?:(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?|::1)$/.test(value)
  )
    return 'local';
  return undefined;
}

/** Read the site preference on every check, including after a change in another tab. */
export function siteAnalyticsOptedOut(): boolean {
  try {
    return (
      typeof document !== 'undefined' &&
      document.cookie
        .split(';')
        .some((part) => part.trim() === 'site_analytics_opt_out=1')
    );
  } catch {
    return true;
  }
}

/** Check preferences before SDK initialization and again before delivery. */
export function privacyRequested(token?: string): boolean {
  const nav =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & {
          globalPrivacyControl?: boolean;
          msDoNotTrack?: string;
        });
  const win =
    typeof window === 'undefined'
      ? undefined
      : (window as Window & { doNotTrack?: string });
  if (
    siteAnalyticsOptedOut() ||
    nav?.globalPrivacyControl === true ||
    [nav?.doNotTrack, nav?.msDoNotTrack, win?.doNotTrack].some((value) =>
      /^(1|yes)$/i.test(String(value)),
    )
  )
    return true;

  if (!token || !win) return false;
  // Check consent before init can download extensions, just like the early beacon.
  const key = '__ph_opt_in_out_' + token;
  try {
    return (
      win.localStorage.getItem(key) === '0' ||
      document.cookie.split(';').some((part) => part.trim() === key + '=0')
    );
  } catch {
    return true;
  }
}

const privateField =
  /^(?:email|email_domain|company|phone|password|query|prompt|input_value|search_keyword|ip|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|twclid|li_fat_id|igshid|ttclid|rdt_cid|epik|qclid|sccid|sscid|oppref|bfcid|irclid|_kx|mc_cid|mc_eid|gad_source)$/i;
const campaign = /^utm_(source|medium|campaign)$/;
// Web Vitals uses camelCase navigationURL in addition to SDK snake_case keys.
const urlField = /(?:url|href|referrer|pathname|source_page)$/i;

function sanitize(
  properties: Record<string, unknown>,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    // The SDK also nests first-touch attribution in $set, $set_once and session fields.
    const field = key.replace(/^\$?(?:initial_|session_entry_)?/, '');
    if (privateField.test(field)) continue;
    if (
      field.startsWith('utm_') &&
      !(
        campaign.test(field) &&
        typeof value === 'string' &&
        /^[\w.-]{1,100}$/.test(value)
      )
    )
      continue;
    if (
      typeof value === 'string' &&
      (urlField.test(field) || /^https?:\/\//i.test(value))
    ) {
      if (/^(?!https?:)[a-z][a-z0-9+.-]*:/i.test(value.trim())) continue;
      clean[key] = value
        .split(/[?#]/, 1)[0]
        ?.replace(/^(https?:\/\/|\/\/)[^/]*@/i, '$1');
    } else if (Array.isArray(value)) {
      clean[key] = value.map((item) => (isBag(item) ? sanitize(item) : item));
    } else {
      clean[key] = isBag(value) ? sanitize(value) : value;
    }
  }
  return clean;
}

function isBag(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/** Apply the same attribution and redaction policy to automatic and explicit events. */
export const beforeSend = ((
  event: CaptureResult | null,
): CaptureResult | null => {
  if (!event || privacyRequested() || typeof window === 'undefined')
    return null;
  const environment = analyticsEnvironment(window.location.host);
  if (!environment) return null;
  return {
    ...event,
    properties: {
      ...sanitize(event.properties),
      project: 'hashbrown',
      environment,
      schema_version: 2,
    },
    ...(event.$set ? { $set: sanitize(event.$set) } : {}),
    ...(event.$set_once ? { $set_once: sanitize(event.$set_once) } : {}),
  };
}) satisfies BeforeSendFn;
