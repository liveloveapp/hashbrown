import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parseDashboard, parseInsight } from './schema.ts';

const HERE = import.meta.dirname;

async function committed(
  dir: string,
): Promise<Array<{ file: string; json: unknown }>> {
  const files = (await readdir(join(HERE, dir)))
    .filter((file) => file.endsWith('.json'))
    .sort();
  return Promise.all(
    files.map(async (file) => ({
      file,
      json: JSON.parse(
        await readFile(join(HERE, dir, file), 'utf8'),
      ) as unknown,
    })),
  );
}

test('schema rejects a funnel without steps and an operator needing a value', () => {
  const funnel = { slug: 'f', posthog_id: null, kind: 'funnel', name: 'F' };
  const comparison = {
    slug: 't',
    posthog_id: null,
    kind: 'trends',
    name: 'T',
    events: [
      {
        event: 'marketing:cta_click',
        properties: [{ key: 'cta_id', operator: 'exact' }],
      },
    ],
  };
  const presence = {
    ...comparison,
    events: [
      {
        event: 'marketing:cta_click',
        properties: [{ key: 'cta_id', operator: 'is_set' }],
      },
    ],
  };

  const parsePresence = () => parseInsight(presence);

  expect(() => parseInsight(funnel)).toThrow(/steps/);
  expect(() => parseInsight(comparison)).toThrow(/value/);
  expect(parsePresence().events[0].properties).toEqual([
    { key: 'cta_id', operator: 'is_set' },
  ]);
});

test('schema rejects unknown traffic rules and invalid percentage definitions', () => {
  const base = {
    slug: 'quality',
    posthog_id: null,
    name: 'Quality',
    kind: 'trends',
    events: [{ event: '$pageview', traffic: 'filtered' }],
  };

  const parse = (changes: object) => parseInsight({ ...base, ...changes });

  expect(() =>
    parse({ events: [{ event: '$pageview', traffic: 'unknown' }] }),
  ).toThrow(/traffic/);
  expect(() => parse({ automation_percentage: 'false' })).toThrow(
    /automation_percentage/,
  );
  expect(() => parse({ automation_percentage: true })).toThrow(
    /automation_percentage/,
  );
});

test('only supported Web Vitals percentiles may specify a math property', () => {
  const valid = {
    event: '$web_vitals',
    math: 'p75',
    math_property: '$web_vitals_LCP_value',
  };
  const parse = (changes: object) =>
    parseInsight({
      slug: 'vitals',
      name: 'Vitals',
      kind: 'trends',
      posthog_id: null,
      events: [{ ...valid, ...changes }],
    });

  expect(() => parse({ event: '$pageview' })).toThrow(/math_property/);
  expect(() => parse({ math_property: undefined })).toThrow(/math_property/);
  expect(() => parse({ math_property: '$web_vitals_FCP_value' })).toThrow(
    /math_property/,
  );
  expect(() => parse({ math: 'total' })).toThrow(/math_property/);
});

test('schema applies defaults and rejects malformed slugs and kinds', () => {
  const minimal = {
    slug: 'pageviews-by-path',
    posthog_id: null,
    kind: 'trends',
    name: 'Pageviews',
    events: [{ event: '$pageview' }],
    breakdown: '$pathname',
  };

  const insight = parseInsight(minimal);
  const dashboard = parseDashboard({
    slug: 'growth-overview',
    posthog_id: 12,
    name: 'Overview',
    description: '',
    tiles: [{ insight: 'pageviews-by-path' }],
  });

  expect(insight).toMatchObject({
    interval: 'day',
    date_from: '-30d',
    description: '',
    events: [{ event: '$pageview', math: 'total', properties: [] }],
  });
  expect(dashboard.tags).toEqual([]);
  expect(() => parseInsight({ ...minimal, slug: 'Bad_Slug' })).toThrow(/slug/);
  expect(() =>
    parseInsight({ ...minimal, breakdown: ['ai_crawler', 'ai_source'] }),
  ).toThrow(/breakdown/);
  expect(() => parseInsight({ ...minimal, kind: 'retention' })).toThrow(/kind/);
  expect(() => parseInsight({ ...minimal, events: [] })).toThrow(/events/);
  expect(() => parseInsight({ ...minimal, posthog_id: 'x' })).toThrow(
    /posthog_id/,
  );
  expect(() =>
    parseDashboard({
      slug: 'd',
      posthog_id: null,
      name: 'D',
      description: '',
      tiles: [{}],
    }),
  ).toThrow(/tiles/);
});

test('Web Vitals samples and percentiles use matching production filters', async () => {
  const definitions = (await committed('insights')).map(({ json }) =>
    parseInsight(json),
  );
  const samples = definitions.find(
    ({ slug }) => slug === 'health-samples',
  )?.events;

  for (const metric of ['lcp', 'inp', 'cls']) {
    const key = `$web_vitals_${metric.toUpperCase()}_value`;
    const measurement = {
      event: '$web_vitals',
      traffic: 'production',
      properties: [{ key, operator: 'is_set' }],
    };
    const p75 = definitions.find(({ slug }) => slug === `health-${metric}`);

    expect(p75?.events).toMatchObject([
      { ...measurement, math: 'p75', math_property: key },
    ]);
    expect(samples).toContainEqual(
      expect.objectContaining({ ...measurement, math: 'total' }),
    );
  }
});

test('every committed dashboard and insight parses, matches its file name, and starts unsynced or synced', async () => {
  const dashboards = await committed('dashboards');
  const insights = await committed('insights');

  const parsedDashboards = dashboards.map(({ file, json }) => ({
    file,
    value: parseDashboard(json),
  }));
  const parsedInsights = insights.map(({ file, json }) => ({
    file,
    value: parseInsight(json),
  }));
  const insightSlugs = new Set(parsedInsights.map(({ value }) => value.slug));

  expect(parsedDashboards.map(({ value }) => value.slug).sort()).toEqual([
    'data-quality',
    'developer-funnel',
    'growth-overview',
    'threadplane-handoff',
    'website-health',
    'website-overview',
  ]);
  const dashboardsBySlug = Object.fromEntries(
    parsedDashboards.map(({ value }) => [value.slug, value]),
  );
  for (const [slug, id, tiles] of [
    [
      'data-quality',
      2576144,
      [
        'quality-pageviews',
        'quality-automation-share',
        'quality-rules',
        'quality-single',
        'quality-coverage',
        'quality-paths',
      ],
    ],
    [
      'developer-funnel',
      2242196,
      [
        'pageviews-by-path',
        'docs-reading-by-framework',
        'code-copies-by-framework',
        'cta-clicks-by-id',
      ],
    ],
    [
      'growth-overview',
      2242197,
      [
        'pageviews-by-path',
        'engaged-sessions',
        'docs-reading-by-framework',
        'pre-analytics-exits-by-trigger',
      ],
    ],
    [
      'threadplane-handoff',
      2242198,
      ['threadplane-handoff-by-surface', 'cta-clicks-by-id'],
    ],
  ] as const) {
    expect(dashboardsBySlug[slug].posthog_id).toBe(id);
    expect(dashboardsBySlug[slug].tiles.map((tile) => tile.insight)).toEqual(
      expect.arrayContaining([...tiles]),
    );
  }
  for (const slug of ['website-overview', 'website-health']) {
    expect(
      new Set(dashboardsBySlug[slug].tiles.map((tile) => tile.insight)).size,
    ).toBe(6);
  }
  for (const { file, value } of [...parsedDashboards, ...parsedInsights]) {
    expect(file).toBe(`${value.slug}.json`);
  }
  for (const { value } of parsedDashboards) {
    for (const tile of value.tiles)
      expect(insightSlugs).toContain(tile.insight);
  }
  for (const { value } of parsedInsights) {
    expect(value).toMatchObject({
      kind: 'trends',
      interval: /^health-(lcp|inp|cls|samples)$/.test(value.slug)
        ? 'week'
        : 'day',
      date_from: '-30d',
    });
  }
});
