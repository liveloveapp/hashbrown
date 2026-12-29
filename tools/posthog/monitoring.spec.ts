import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';

test('daily alert thresholds follow their intended pageview series', () => {
  const rules = JSON.parse(
    readFileSync(new URL('./alerts.json', import.meta.url), 'utf8'),
  );
  const targets = [];
  for (const rule of rules) {
    const path = new URL(
      './insights/' + rule.insight + '.json',
      import.meta.url,
    );
    const insight = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(insight.interval, 'day');
    assert.ok(insight.posthog_id > 0);
    const series = insight.events[rule.series_index];
    assert.equal(series.event, '$pageview');
    assert.equal(series.math, 'total');
    assert.equal(series.name, rule.series);
    targets.push([series.traffic, rule.lower, rule.upper]);
  }

  assert.deepEqual(targets, [
    ['audience', 1, null],
    ['invalid-context', null, 0],
    ['missing-session', null, 4],
  ]);
});
