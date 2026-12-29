/**
 * The machine-readable contract for hashbrown.dev's PostHog events: which
 * properties each event must carry, may carry, and may be broken down by.
 * Committed insights are checked against it in tests, and `quality:live`
 * checks sampled production events against it. `docs/growth/taxonomy.md` is
 * the human-readable counterpart.
 */

/**
 * Properties no event may ever carry: content, identifiers and endpoints that
 * could leak a prompt, a conversation or a private address.
 */
export const TELEMETRY_FORBIDDEN_PROPERTIES = [
  'prompt',
  'messages',
  'threadId',
  'runId',
  'apiUrl',
  'url',
  'error',
  'schema',
  'toolArgs',
  'componentProps',
] as const;

/** What one event must, may, and may be broken down by. */
export interface TelemetryEventContract {
  /** Properties that must be present and non-empty. */
  readonly requiredProperties: readonly string[];
  /** Every property the event may carry (includes the required ones). */
  readonly allowedProperties: readonly string[];
  /** Properties insights may break the event down by. */
  readonly allowedBreakdowns: readonly string[];
}

const UNSTUCK_FORM: TelemetryEventContract = {
  requiredProperties: [],
  allowedProperties: ['surface', 'source_page', 'error_reason'],
  allowedBreakdowns: ['surface'],
};

/**
 * The contract, keyed by event name. The `marketing:unstuck_form_*` events are
 * declared ahead of the form that fires them.
 */
const eventProperties: Readonly<Record<string, TelemetryEventContract>> = {
  $pageview: {
    requiredProperties: [],
    // `navigation_type` is set by posthog-js itself (navigate, reload,
    // back_forward); it carries no visitor data.
    allowedProperties: [
      '$pathname',
      '$referring_domain',
      'title',
      'navigation_type',
    ],
    allowedBreakdowns: ['$pathname', '$referring_domain'],
  },
  'marketing:cta_click': {
    requiredProperties: ['cta_id', 'surface'],
    allowedProperties: [
      'cta_id',
      'surface',
      'destination_url',
      'source_section',
      'source_page',
    ],
    allowedBreakdowns: ['cta_id', 'surface', 'source_page'],
  },
  'marketing:install_command_copied': {
    requiredProperties: ['surface', 'framework'],
    allowedProperties: ['surface', 'framework', 'source_page'],
    allowedBreakdowns: ['surface', 'framework'],
  },
  'marketing:threadplane_cta_click': {
    requiredProperties: ['surface'],
    allowedProperties: ['surface', 'destination_url', 'source_page'],
    allowedBreakdowns: ['surface', 'source_page'],
  },
  'marketing:engaged_time': {
    requiredProperties: ['engaged_seconds'],
    allowedProperties: ['engaged_seconds', 'source_page'],
    allowedBreakdowns: ['engaged_seconds'],
  },
  'marketing:ai_crawler_visit': {
    requiredProperties: ['ai_crawler'],
    allowedProperties: ['ai_crawler', 'source_page', 'user_agent'],
    allowedBreakdowns: ['ai_crawler'],
  },
  'marketing:ai_referral_visit': {
    requiredProperties: ['ai_source'],
    allowedProperties: ['ai_source', 'source_page'],
    allowedBreakdowns: ['ai_source'],
  },
  'marketing:pre_analytics_exit': {
    requiredProperties: [],
    allowedProperties: [
      'elapsed_ms',
      'trigger',
      'source_page',
      'referrer_host',
      'viewport_width',
      'effective_type',
    ],
    allowedBreakdowns: ['trigger'],
  },
  'docs:page_viewed': {
    requiredProperties: ['pathname', 'framework'],
    allowedProperties: ['pathname', 'framework', 'source_page'],
    allowedBreakdowns: ['framework', 'pathname'],
  },
  'docs:quickstart_action': {
    requiredProperties: ['framework', 'action'],
    allowedProperties: ['framework', 'action', 'source_page'],
    allowedBreakdowns: ['framework', 'action'],
  },
  'docs:quickstart_receipt': {
    requiredProperties: ['framework', 'stream_receipt'],
    allowedProperties: ['framework', 'stream_receipt', 'source_page'],
    allowedBreakdowns: ['framework'],
  },
  'docs:code_copied': {
    requiredProperties: ['pathname', 'framework', 'language'],
    allowedProperties: ['pathname', 'framework', 'language', 'source_page'],
    allowedBreakdowns: ['framework', 'language'],
  },
  'marketing:unstuck_form_submit': UNSTUCK_FORM,
  'marketing:unstuck_form_success': UNSTUCK_FORM,
  'marketing:unstuck_form_fail': UNSTUCK_FORM,
};

/** Allow v2 website metadata without invalidating previously collected events. */
const websiteContext = ['project', 'environment', 'schema_version'];
export const TELEMETRY_EVENT_CONTRACT: Readonly<
  Record<string, TelemetryEventContract>
> = Object.fromEntries(
  Object.entries(eventProperties).map(([name, contract]) => [
    name,
    {
      ...contract,
      allowedProperties: [...contract.allowedProperties, ...websiteContext],
      allowedBreakdowns: [...contract.allowedBreakdowns, ...websiteContext],
    },
  ]),
);

/** Numeric SDK properties that support 75th-percentile Web Vitals trends. */
export const WEB_VITAL_PROPERTIES = [
  '$web_vitals_LCP_value',
  '$web_vitals_INP_value',
  '$web_vitals_CLS_value',
] as const;

/** Additional SDK signals for aggregate trends stay outside event sampling. */
export const DASHBOARD_EVENT_CONTRACT: Readonly<
  Record<string, TelemetryEventContract>
> = {
  ...TELEMETRY_EVENT_CONTRACT,
  $pageleave: {
    requiredProperties: [],
    allowedProperties: websiteContext,
    allowedBreakdowns: websiteContext,
  },
  $web_vitals: {
    requiredProperties: [],
    allowedProperties: [...WEB_VITAL_PROPERTIES, ...websiteContext],
    allowedBreakdowns: websiteContext,
  },
};

/**
 * Shape of an event name the website sends: a PostHog built-in (`$name`) or
 * `namespace:snake_case` in the `marketing` or `docs` namespace.
 */
export const EVENT_NAME_PATTERN = /^(?:\$[a-z_]+|(?:marketing|docs):[a-z_]+)$/;

/**
 * Event names written in backticks in a markdown document, such as
 * `docs/growth/taxonomy.md`.
 *
 * @param markdown - The document text.
 * @returns Every backticked string that is a valid event name.
 */
export function documentedEvents(markdown: string): Set<string> {
  const documented = new Set<string>();
  for (const match of markdown.matchAll(/`([^`\s]+)`/g)) {
    if (EVENT_NAME_PATTERN.test(match[1])) documented.add(match[1]);
  }
  return documented;
}
