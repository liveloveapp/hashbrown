import { chromium, expect, type Locator, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { workbenchOrigin } from '../components/workbench/workbench-lessons';
import {
  verifyProviderRun,
  workbenchReleaseMatrix,
} from './workbench-release-matrix';
import { repoRoot } from '../lib/repo-root';

const site = new URL(
  process.env.DOCS_PRODUCTION_ORIGIN || 'https://hashbrown.dev',
).origin;
const origin = workbenchOrigin();
const matrix = workbenchReleaseMatrix({
  lessons: process.env.WORKBENCH_LESSONS || undefined,
  live: process.env.WORKBENCH_LIVE === '1',
});
type Case = (typeof matrix)[number];
const button = (root: Page | Locator, name: string) =>
  root.getByRole('button', { name, exact: true });

async function verifyPlayer(root: Locator, row: Case) {
  await expect(root.locator('.wb-result-play'), 'Replay ready').toHaveText(
    'Replay',
    {
      timeout: 20000,
    },
  );
  const { sdk, id } = row;
  const location = await root.evaluate((el) => el.ownerDocument.location.href);
  const url = new URL(location);
  expect(url.origin).toBe(origin);
  expect(url.pathname).toBe('/' + sdk + '.html');
  expect(url.searchParams.get('lesson')).toBe(id);
  const clock = root.locator('.wb-result-footer > span').first();
  await expect(clock, 'Replay starts at step one').toHaveText(/^Step 1 of /);
  const height = await root.evaluate((el) => el.clientHeight);
  if (await button(root, 'Next step').isEnabled())
    await button(root, 'Next step').click();
  const step = await clock.innerText();
  await button(root, 'Inspect').click();
  await expect(root.locator('.wb-result-inspect pre').first()).not.toBeEmpty();
  await button(root, 'Source').click();
  const hit = root.locator('.wb-result-file.is-excerpt .wb-source-hit').first();
  await expect(hit, 'Step code highlight').toHaveText(/\S/, { timeout: 15000 });
  if (row.width === 1366) {
    const line = await hit.innerText();
    await button(root, 'Full file').click();
    await expect(
      root.locator('.wb-result-file:not(.is-excerpt) .wb-source-hit').first(),
    ).toBeVisible();
    await button(root, 'Step code').click();
    await expect(hit, 'Full file round trip').toHaveText(line);
  }
  await button(root, 'Steps').click();
  expect(await clock.innerText()).toBe(step);
  expect(await root.evaluate((el) => el.clientHeight)).toBe(height);
  expect(
    await root.evaluate((el) =>
      Math.max(
        ...[
          el,
          ...el.querySelectorAll(
            '.wb-result-grid,.wb-result-top,.wb-result-footer',
          ),
        ].map((item) => item.scrollWidth - item.clientWidth),
      ),
    ),
  ).toBeLessThanOrEqual(1);
}

async function verifyLive(root: Locator, row: Case) {
  const send = button(root, 'Send').last();
  const state = root.locator('.wb-recorded').first();
  if (row.id === 'debugging') {
    const deny = root.getByRole('checkbox', { name: 'Demo denial' });
    const prompt = root.locator('textarea:visible');
    const sample = await prompt.inputValue();
    await deny.check();
    await send.click();
    await expect(state).toHaveText('Failed');
    await expect(
      root.getByText(/Turn off .*Deny requests/).first(),
    ).toBeVisible();
    await deny.uncheck();
    await prompt.fill(sample);
  }
  await send.click();
  if (row.id === 'interrupts') {
    await expect(state).toHaveText('Paused', { timeout: 60000 });
    for (const answer of await root.locator('select:visible').all())
      await answer.selectOption({ label: 'Approve' });
    await button(root, 'Submit answers').click();
  }
  await expect(state).toHaveText(/^(Complete|Proposed)$/, {
    timeout: 60000,
  });
  await button(root, 'Source').click();
  await expect(
    root.locator('.wb-result-file.is-excerpt .wb-source-hit').first(),
  ).toHaveText(/\S/, { timeout: 15000 });
}

async function check(page: Page, row: Case) {
  const { path, width, sdk, live, surface, launcher, index } = row;
  const standalone = surface === 'standalone';
  const responses: { status: number; source?: string }[] = [];
  const errors: string[] = [];
  let sending = false;
  page.setDefaultTimeout(18000);
  page.on('pageerror', (error) => errors.push(error.name));
  await page.route('**/api/workbench/**', (route) => {
    if (sending && new URL(route.request().url()).origin === origin)
      return route.continue();
    errors.push('Unexpected API request during replay');
    return route.abort();
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith('/api/workbench/')) {
      responses.push({
        status: response.status(),
        source: response.headers()['x-workbench-source'],
      });
    }
  });
  await page.setViewportSize({ width, height: width === 1366 ? 840 : 740 });
  await page.context().addCookies([{ name: 'hb-sdk', value: sdk, url: site }]);
  const nav = await page.goto((standalone ? origin : site) + path, {
    waitUntil: 'domcontentloaded',
  });
  expect(nav?.status()).toBe(200);
  if (launcher) await button(page, 'Open the workbench').click();
  const panel = page
    .locator('[data-component="workbench-panel"]:visible')
    .nth(index);
  const player = (mode: string) =>
    standalone
      ? page.locator('.wb-results:visible')
      : panel
          .frameLocator('iframe:visible[src*="embed=' + mode + '"]')
          .locator('.wb-results:visible');
  if (!standalone) {
    await page.waitForLoadState('load');
    // A replay-only embed hides its single tab once the player takes over.
    await panel.locator('[role="tablist"]').waitFor({ state: 'attached' });
    await panel.evaluate((el) =>
      el.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
  }
  await verifyPlayer(player('replay'), row);
  if (live) {
    if (standalone) await button(player('replay'), 'Live').click();
    else await panel.getByRole('tab', { name: 'Live', exact: true }).click();
    sending = true;
    try {
      await verifyLive(player('live'), row);
    } catch (error) {
      if (responses.length) verifyProviderRun(responses, row.id);
      throw error;
    }
  }
  expect(errors).toEqual([]);
  return live ? verifyProviderRun(responses, row.id) : 0;
}

const output = join(repoRoot(), 'dist/docs-workbench/release');
await mkdir(output, { recursive: true });
const results: (Case & { requests?: number; error?: string })[] = [];
const writeReport = () =>
  writeFile(
    join(output, 'report.json'),
    JSON.stringify({ site, origin, expected: matrix.length, results }, null, 2),
  );
const browser = await chromium.launch();
try {
  await writeReport();
  for (const row of matrix) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    try {
      results.push({ ...row, requests: await check(page, row) });
    } catch (error) {
      const message =
        error instanceof Error
          ? stripVTControlCharacters(error.message)
              .split('\n')
              .slice(0, 3)
              .join(' ')
              .trim()
          : 'Browser check failed';
      results.push({ ...row, error: message });
      console.error(row.sdk, row.path, row.width, message);
    } finally {
      await page.close();
    }
    if (results.length % 10 === 0) {
      await writeReport();
      console.log(results.length + '/' + matrix.length + ' checked');
    }
  }
} finally {
  await browser.close();
  await writeReport();
}
const failures = results.filter((row) => row.error !== undefined);
console.log(
  results.length +
    ' placements, ' +
    results.filter((row) => row.live).length +
    ' Live checks, ' +
    failures.length +
    ' failures',
);
if (failures.length) process.exitCode = 1;
