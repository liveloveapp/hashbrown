# hashbrown.dev event taxonomy

The closed set of PostHog events hashbrown.dev sends. Every name in backticks
below is checked by tests in `tools/posthog`:

- `code-taxonomy.spec.ts` fails when `www` fires or declares an event that is
  not listed here.
- `taxonomy.spec.ts` fails when a committed insight or a contract entry uses an
  event that is not listed here.
- `telemetry-contract.ts` holds the machine-readable version of the property
  columns; `telemetry-contract.spec.ts` checks every insight against it, and
  `npx nx quality:live posthog` checks sampled production events against it.

PostHog measures engagement only. Nothing in PostHog authorizes an email, and
PostHog never receives contact PII: no email, no Git identity, no connection
string, no prompt or message content. Lifecycle facts (installs, activation,
email) live in Neon; see `npx nx run growth:report`.

## Sources

Events carry a `$lib` tag naming the sender: `posthog-js` (web),
`hashbrown-pre-analytics-beacon`, and `hashbrown-website-middleware`.

## Excluding your own visits

Open [analytics preferences](https://hashbrown.dev/privacy/analytics) in each
browser profile you use and opt out. Reload any open tabs. The site stores
`site_analytics_opt_out=1` for up to 400 days. It stops future PostHog
events, including early exits and AI referrals, and the website growth
collector. The preferences page is untracked. Existing data stays intact.
To undo this preference, clear only this cookie. Other opt-outs still apply.

## Conventions

Website events carry `project` (`hashbrown`), `environment` (`production` or
`local`) and `schema_version` (2). Earlier events can omit those fields.
All three fields are available for filtering and breakdowns.
Only hashbrown.dev and www.hashbrown.dev capture by default. Set
`NEXT_PUBLIC_POSTHOG_CAPTURE_LOCAL=true` for explicit loopback testing.
Preview hosts remain excluded. The browser and early exit beacon honor Do Not
Track and Global Privacy Control. The AI proxy honors the equivalent request
headers. The SDK masks text and element attributes and only processes profiles
for identified users. It disables session recording, surveys and feature flag
requests, which use a separate delivery path from the event privacy hook.
The support form, search form and API search field opt out of autocapture
with `ph-no-capture`. Explicit support submission outcomes stay available.

The SDK strips query strings and fragments from URL fields before delivery.
Campaign attribution retains only `utm_source`, `utm_medium` and `utm_campaign`
with short labels containing letters, numbers, underscores, periods or hyphens.
The `install_copy` CTA counts attempts. A successful clipboard write emits
a separate event and does not establish package installation.

- Event names are `namespace:snake_case` (`marketing:` or `docs:`), or a
  PostHog built-in starting with `$`.
- Properties are snake_case.
- `source_page` is always a pathname: never a query string or hash.
- `destination_url` has its query string and hash removed.
- New events are added to `www/src/lib/analytics/events.ts`, this file, and
  `tools/posthog/telemetry-contract.ts` in the same change.

## Forbidden properties

No event may carry any of: `prompt`, `messages`, `threadId`, `runId`,
`apiUrl`, `url`, `error`, `schema`, `toolArgs`, `componentProps`.
`quality:live` also fails on any property name or value shaped like an email
address. It ignores `$*` and `utm_*` properties, click ids (`gclid`, `fbclid`,
and similar), `token`, `uuid` and `distinct_id`.

## PostHog built-ins (posthog-js)

Sent by posthog-js in the browser (`www/instrumentation-client.ts`), through
the `/_/ingest` proxy.

| Event          | When                                                                                                                                                       | Contract properties                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `$pageview`    | Every page load and every App Router soft navigation (`capture_pageview: 'history_change'`).                                                               | Break down views by `$pathname` or `$referring_domain`. Also allows `title` and `navigation_type`. |
| `$pageleave`   | When a page is left (`capture_pageleave: 'if_capture_pageview'`).                                                                                          | The website health dashboard counts page leaves on production hosts. |
| `$autocapture` | Clicks, form submits and changes (`autocapture: true`). Needs the project-level `autocapture_opt_out: false`, enforced by `npx nx settings:apply posthog`. | Not in the contract; not charted.                                        |
| `$web_vitals`  | Core Web Vitals (`capture_performance: { web_vitals: true }`).                                                                                             | The website health dashboard shows the weekly 75th percentile and sample counts for each metric. |

The dashboard contract includes `$pageleave` and `$web_vitals` for aggregate
queries. The daily event sample continues to check `$pageview` and the custom
events. For each Web Vital, the `is_set` filter selects events that report
that metric. LCP and INP use milliseconds (`$web_vitals_LCP_value` and
`$web_vitals_INP_value`). CLS is a unitless score (`$web_vitals_CLS_value`).
Read each percentile together with its sample count.

Website audience trends cover the production hosts after excluding suspected
automation. Health checks retain all production traffic. A current pageview
carries the correct project, production environment and schema version 2.
Invalid context counts partial or incorrect values. Older events missing all
three fields remain in production totals without counting as invalid.

## Marketing

| Event                             | When                                                                                                                                                                                                                                                                                                                                           | Required            | Also allowed                                                                                | Breakdowns                         | Source                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `marketing:cta_click`             | A tracked call to action is clicked. `cta_id` is a stable id (`hero_quick_start`, `install_copy`, `nav_*`, `copy_*`, …); `surface` is `home`, `nav`, `footer`, `docs`, `blog` or `unstuck`.                                                                                                                                                    | `cta_id`, `surface` | `destination_url`, `source_section`, `source_page`                                          | `cta_id`, `surface`, `source_page` | `www/src/lib/analytics/client.ts`                                                        |
| `marketing:install_command_copied` | The install command reached the clipboard. No command text is sent. | `surface`, `framework` | `source_page` | `surface`, `framework` | `www/src/components/home/InstallCommand.tsx` |
| `marketing:threadplane_cta_click` | A link from hashbrown.dev to threadplane is clicked. `surface` is `homepage_banner`, `footer`, `docs_platforms`, `blog` or `email`.                                                                                                                                                                                                            | `surface`           | `destination_url`, `source_page`                                                            | `surface`, `source_page`           | `www/src/lib/analytics/client.ts`                                                        |
| `marketing:engaged_time`          | Visible time on a pathname crosses 10 s, then 30 s; once per threshold per pathname, restarted on soft navigation. `engaged_seconds` is `10` or `30`.                                                                                                                                                                                          | `engaged_seconds`   | `source_page`                                                                               | `engaged_seconds`                  | `www/src/components/site/EngagedTimeSignal.tsx`, `www/src/lib/analytics/engaged-time.ts` |
| `marketing:ai_crawler_visit`      | An AI crawler (GPTBot, ClaudeBot, PerplexityBot, …); `ai_crawler` is the lowercased user-agent token of the crawler that requested the page or an AI-facing file. The Next.js proxy sends anonymous events without GeoIP, deduplicates by crawler, path and hour, and caps each process at 500 events per hour. `user_agent` is truncated to 200 characters. | `ai_crawler`        | `source_page`, `user_agent`                                                                 | `ai_crawler`                       | `www/src/proxy.ts`, `www/src/lib/analytics/ai-traffic.ts`                           |
| `marketing:ai_referral_visit`     | A visitor arrives from an AI answer engine (ChatGPT, Perplexity, Claude, Gemini, Copilot, You.com), by referrer host; `ai_source` is a slug such as `chatgpt`. The Next.js proxy sends anonymous events.                                                                                                                                           | `ai_source`         | `source_page`                                                                               | `ai_source`                        | `www/src/proxy.ts`, `www/src/lib/analytics/ai-traffic.ts`                           |
| `marketing:pre_analytics_exit`    | A visitor leaves before posthog-js has loaded. Sent at most once by the inline beacon, which posthog-js disarms after init. `trigger` is `pagehide` or `visibilitychange`.                                                                                                                                                                     | –                   | `elapsed_ms`, `trigger`, `source_page`, `referrer_host`, `viewport_width`, `effective_type` | `trigger`                          | `www/src/lib/analytics/pre-analytics-beacon.ts`                                          |
| `marketing:unstuck_form_submit`   | The unstuck form is submitted. Fired by the `/unstuck` form.                                                                                                                                                                                                                                                                                   | –                   | `surface`, `source_page`, `error_reason`                                                    | `surface`                          | `www/src/components/unstuck/use-unstuck-form.ts`                                         |
| `marketing:unstuck_form_success`  | The form submission is accepted. Fired by the `/unstuck` form.                                                                                                                                                                                                                                                                                 | –                   | `surface`, `source_page`, `error_reason`                                                    | `surface`                          | `www/src/components/unstuck/use-unstuck-form.ts`                                         |
| `marketing:unstuck_form_fail`     | The form submission fails; `error_reason` is one of `api_error`, `network_error`, or `rate_limited`, never a message. Fired by the `/unstuck` form.                                                                                                                                                                               | –                   | `surface`, `source_page`, `error_reason`                                                    | `surface`                          | `www/src/components/unstuck/use-unstuck-form.ts`                                         |

## Docs

| Event              | When                                                                                                       | Required                            | Also allowed  | Breakdowns              | Source                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------- | ----------------------- | --------------------------------- |
| `docs:page_viewed` | A `/docs/react/…` or `/docs/angular/…` page is viewed, including soft navigations.                         | `pathname`, `framework`             | `source_page` | `framework`, `pathname` | `www/src/lib/analytics/client.ts` |
| `docs:code_copied` | A docs code block is copied. `language` is the fence language or `unknown`; the code itself is never sent. | `pathname`, `framework`, `language` | `source_page` | `framework`, `language` | `www/src/lib/analytics/client.ts` |
| `docs:quickstart_action` | Quickstart video play or end, path click, or successful agent prompt copy. | `framework`, `action` | `source_page` | `framework`, `action` | `QuickstartActions.tsx`, `CopyButton.tsx` |
| `docs:quickstart_receipt` | A reader elects to share a live development result from the downloaded starter. | `framework`, `stream_receipt` | `source_page` | `framework` | `StreamReceipt.tsx` |

The quickstart counts `video_play`, `video_end`, `starter_click`, `manual_click`, `agent_click`, `live_setup_click` and `workbench_click` once per page visit. A playback end can include seeking. A starter click does not establish an install. The actions `agent_build_copy`, `agent_debug_copy` and `agent_extend_copy` require a successful clipboard write. They are excluded from the code copy counts.

A receipt contains a framework-scoped hash of the development session. Match it to the same framework and an independently observed first stream after the quickstart visit and before the opt-in. Exclude ambiguous hashes. Only report aggregate matches, a lower bound. The manual tutorial and scripted replay do not offer this opt-in.


## Dashboards

Dashboards and insights are code in `tools/posthog/dashboards` and
`tools/posthog/insights`; see `tools/posthog/README.md`.

| Dashboard                      | Insights                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| Website · Growth overview      | pageviews by path, engaged page views, docs reading by framework, pre-analytics exits by trigger |
| Website · Developer funnel     | pageviews by path, docs reading by framework, code copies by framework, CTA clicks by id         |
| Website · Threadplane hand-off | threadplane hand-off by surface, CTA clicks by id                                                |
| Growth · Traffic quality       | raw and filtered pageviews, suspected share, rules, single-page sessions, coverage, affected paths |

The Website dashboards exclude suspected automated sessions at query time.
See the [traffic rules](../../tools/posthog/README.md#browser-traffic) for
the criteria and limitations.

The `ai-crawlers` and `ai-referrals` insights are synced but on no dashboard.
