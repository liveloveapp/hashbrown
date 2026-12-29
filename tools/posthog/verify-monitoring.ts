// Read-only integration check. Keep subscriber identities and raw events out of logs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parseDashboard, parseInsight } from './schema.ts';
import { toPostHogInsight } from './sync.ts';

const project = 677870;
const key = process.env['POSTHOG_PERSONAL_API_KEY_READONLY'];
assert.ok(key, 'Set POSTHOG_PERSONAL_API_KEY_READONLY');
assert.equal(
  process.env['POSTHOG_PROJECT_ID'],
  String(project),
  'Wrong PostHog project',
);

function json(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(
    'https://us.posthog.com/api/projects/' + project + '/' + path,
    {
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    },
  );
  assert.ok(response.ok, path + ' returned ' + response.status);
  return (await response.json()) as T;
}

type Tile = {
  insight?: { id: number; query: { source?: { version?: number } } } | null;
};
type Rule = {
  id: string;
  name: string;
  insight: string;
  series: string;
  series_index: number;
  lower: number | null;
  upper: number | null;
};
type Alert = {
  insight: { id: number };
  name: string;
  enabled: boolean;
  state: string;
  calculation_interval: string;
  config: { series_index: number; check_ongoing_interval: boolean };
  threshold: {
    configuration: {
      type: string;
      bounds: { lower: number | null; upper: number | null };
    };
  };
  condition: { type: string };
  last_checked_at: string | null;
  subscribed_users: unknown[];
};

const files = readdirSync(new URL('./dashboards/', import.meta.url)).filter(
  (f) => f.endsWith('.json'),
);
const linked = new Map<string, number>();
for (const file of files) {
  const board = parseDashboard(json('./dashboards/' + file));
  assert.ok(board.posthog_id, 'Unsynced dashboard ' + board.slug);
  const saved = await get<{ tiles: Tile[] }>(
    'dashboards/' + board.posthog_id + '/',
  );
  for (const { insight } of board.tiles) {
    const local = parseInsight(json('./insights/' + insight + '.json'));
    assert.ok(local.posthog_id, 'Unsynced insight ' + insight);
    const tile = saved.tiles.find((t) => t.insight?.id === local.posthog_id);
    assert.ok(tile?.insight?.query, board.slug + ' is missing ' + insight);
    // PostHog adds a query schema version. Compare every other persisted field.
    const query = tile.insight.query;
    if (query.source) delete query.source.version;
    const expected = toPostHogInsight(local) as { query: unknown };
    assert.ok(
      isDeepStrictEqual(query, expected.query),
      'Query changed for ' + insight,
    );
    linked.set(insight, local.posthog_id);
  }
  console.log(board.name, board.tiles.length, 'managed tiles verified');
}

const rules = json('./alerts.json') as Rule[];
assert.equal(rules.length, 3);
for (const rule of rules) {
  const alert = await get<Alert>('alerts/' + rule.id + '/');
  assert.equal(alert.name, rule.name);
  assert.equal(alert.insight.id, linked.get(rule.insight), rule.name);
  assert.equal(alert.enabled, true, rule.name);
  assert.equal(alert.calculation_interval, 'daily', rule.name);
  assert.equal(alert.config.series_index, rule.series_index, rule.name);
  assert.equal(alert.config.check_ongoing_interval, false, rule.name);
  assert.equal(alert.condition.type, 'absolute_value', rule.name);
  assert.equal(alert.threshold.configuration.type, 'absolute', rule.name);
  assert.deepEqual(
    alert.threshold.configuration.bounds,
    { lower: rule.lower, upper: rule.upper },
    rule.name,
  );
  assert.ok(
    alert.subscribed_users.length > 0,
    'No subscribers for ' + rule.name,
  );
  assert.ok(
    alert.last_checked_at &&
      Date.parse(alert.last_checked_at) >= Date.now() - 48 * 3600000,
    'No recent check for ' + rule.name,
  );
  assert.equal(alert.state, 'Not firing', rule.name);
  console.log(rule.name, alert.state, alert.last_checked_at);
}
