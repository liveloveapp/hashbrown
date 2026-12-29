/** Series selectors for managed trends. Raw capture is never modified. */
export const trafficModes = [
  'raw',
  'filtered',
  'production',
  'audience',
  'current',
  'invalid-context',
  'google',
  'direct',
  'suspected',
  'missing-session',
  'unexpected-host',
  'single',
] as const;

/** Optional traffic selection on a trend series. */
export type TrafficMode = (typeof trafficModes)[number];

/** Series A counts suspected pageviews and B counts every pageview. */
export const percentageFilter = {
  formula: '100 * A / B',
  aggregationAxisPostfix: '%',
};

const production = "properties.$host IN ('hashbrown.dev', 'www.hashbrown.dev')";
const session = "coalesce(properties.$session_id, '')";
// Keep whole UTC hours and sessions even when a chart starts mid-burst.
// The audit covers traffic since October 2026. Older history stays raw.
const since = "timestamp >= '2026-10-01'";

const googleProfile = `${production}
  AND properties.$referring_domain = 'www.google.com'
  AND properties.$browser = 'Chrome' AND properties.$os = 'Linux'
  AND toInt(properties.$screen_width) = 1920 AND toInt(properties.$screen_height) = 1080
  AND properties.$timezone = 'America/New_York'
  AND properties.$geoip_country_code = 'US'
  AND coalesce(properties.$geoip_city_name, '') = ''`;

const google = `(${googleProfile} AND toStartOfHour(timestamp) IN (
  SELECT toStartOfHour(timestamp) FROM events
  WHERE ${since} AND event = '$pageview' AND ${googleProfile}
  GROUP BY toStartOfHour(timestamp)
  HAVING uniqExact(properties.$pathname) >= 100
))`;

// Observed rotating Chrome versions. Do not generalize to language or region alone.
const direct = `(${production}
  AND properties.$referring_domain = '$direct'
  AND properties.$browser = 'Chrome' AND properties.$os IN ('Windows', 'Mac OS X')
  AND toInt(properties.$browser_version) IN (148, 149, 150, 158, 159, 160)
  AND properties.$browser_language = 'zh-CN')`;

function sessions(profile?: string) {
  // Passive page metadata is not evidence of engagement. Any other signal,
  // including a page leave, a click or Web Vitals, conservatively keeps the visit.
  const suspect = profile
    ? `
  AND countIf(event NOT IN ('$pageview', 'docs:page_viewed', 'docs:workspace_runtime_status_changed')) = 0
  AND countIf(event = '$pageview' AND (${profile})) = 1`
    : '';
  return `${session} IN (
  SELECT properties.$session_id FROM events
  WHERE ${since} AND ${session} != ''
  GROUP BY properties.$session_id
  HAVING countIf(event = '$pageview') = 1${suspect}
)`;
}

const suspected = sessions(`${google} OR ${direct}`);
const filtered = `NOT (${suspected})`;
const currentContext = `properties.project = 'hashbrown'
  AND properties.environment = 'production'
  AND toString(properties.schema_version) = '2'`;
// Before the browser rollout, all three fields were absent. A partially
// populated context is a collection error even if the other fields match.
const hasContext = `isNotNull(properties.project)
  OR isNotNull(properties.environment)
  OR isNotNull(properties.schema_version)`;
const filters = {
  filtered,
  production,
  audience: `${production} AND ${filtered}`,
  current: `${production} AND ${currentContext}`,
  'invalid-context': `${production} AND (${hasContext}) AND NOT coalesce((${currentContext}), false)`,
  google: sessions(google),
  direct: sessions(direct),
  suspected,
  single: sessions(),
  'missing-session': `${session} = ''`,
  'unexpected-host': `NOT coalesce(${production}, false)`,
};

/** Match managed website events only. Dedicated AI and product telemetry stay raw. */
export function trafficProperties(event: string, mode?: TrafficMode) {
  const browser = /^(\$pageview$|marketing:(?!ai_)|docs:|blog:)/.test(event);
  const selection = mode ?? (browser ? 'filtered' : 'raw');
  return selection === 'raw'
    ? []
    : [{ type: 'hogql', key: filters[selection] }];
}
