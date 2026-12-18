import { type Browser, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { workbenchScriptedPrompt } from '../../examples/quickstart/runtime/workbench-lesson-prompts';
import type { WorkbenchReleaseResult } from '../../examples/quickstart/runtime/workbench-release-result';
import { saveWorkbenchCapture } from './workbench-capture-file';

/** Runs the local SDK scenarios through the same composer shown in the hosted workbench. */
export async function verifyScriptedWorkbench({
  browser,
  framework,
  lesson,
  origin,
  work,
  live,
  recording,
}: {
  browser: Browser;
  framework: string;
  lesson: WorkbenchReleaseResult['kind'];
  origin: string;
  work: string;
  live: boolean;
  recording: boolean;
}) {
  const base = resolve(
    work,
    `${framework}-${lesson}-${live ? 'live' : 'fixture'}`,
  );
  const viewport = { width: 1600, height: 1000 };
  const page = await browser.newPage({
    viewport,
    ...(recording ? { recordVideo: { dir: work, size: viewport } } : {}),
  });
  const started = Date.now();
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('request', (request) => {
    if (
      request.method() === 'POST' ||
      new URL(request.url()).pathname.startsWith('/api/')
    )
      failures.push(request.url());
  });
  try {
    await page.goto(`${origin}/${framework}.html?lesson=${lesson}&mode=live`);
    const results = page.locator('.wb-results:visible');
    const send = results.locator('[data-send]');
    await expect(results.locator('textarea')).toHaveValue(
      workbenchScriptedPrompt(lesson),
    );
    await expect(results.locator('textarea')).not.toBeEditable();
    await expect(send).toHaveText('Run');
    if (recording) await page.waitForTimeout(1850);
    await send.click();
    // The playback bar replaces Run after submission. Keep the pointer off its steps.
    await page.mouse.move(1, 1);
    await expect(results.locator('.wb-recorded')).toHaveText(/Complete/);
    const output = results.locator('.wb-recorded-result:visible');
    if (lesson === 'tool-grouping') {
      const rows = output.locator('article');
      await expect(rows).toHaveCount(2);
      const summary = rows.first().locator('summary');
      await expect(summary).toHaveText('2 orders found');
      await expect(rows.last().locator('strong')).toHaveText(
        'Order #1043 failed',
      );
      await expect(rows.last().locator('p')).toHaveText(
        'Order service timed out.',
      );
      if (!recording) {
        await summary.click();
        await expect(rows.first().locator('p')).toHaveText([
          'Order #1041 found',
          'Order #1042 found',
        ]);
        await expect(rows.last()).toBeVisible();
      }
    } else if (lesson === 'subagents') {
      await expect(
        output.locator('article[data-status="complete"] strong'),
      ).toHaveText([
        'Returns /window · complete',
        'Returns /receipt · complete',
      ]);
      await expect(output.locator('article p')).toHaveText([
        'The return window is 30 days.',
        'A receipt is required.',
      ]);
    } else if (lesson === 'http-retries') {
      await expect(output.locator('dd')).toHaveText(['HTTP 429', 'HTTP 200']);
      await expect(output.locator('p')).toHaveText(
        'Returns are accepted within 30 days with a receipt.',
      );
    } else {
      const expected = {
        'custom-schema': [
          '9 to 11 a.m. · Valid',
          '17:00:00.000Z',
          'Choose an end time after the start time.',
        ],
        'schema-interop': [
          'Skillet',
          'Zod',
          'ArkType',
          '120 min',
          'Invalid end',
          'Local time',
          '123 ms',
        ],
        'conversation-recovery': [
          'Order #1041',
          'RL-1041',
          'Browser tool calls',
        ],
        'expose-markdown': ['30 days', 'receipt'],
        'sources-attribution': [
          '2 sources',
          '3 attributions',
          'Returns policy',
          'Carrier requirements',
        ],
        'provider-code-execution': [
          'Code Interpreter',
          '$42.00',
          'refund-1041.csv',
        ],
      }[lesson];
      for (const text of expected) await expect(output).toContainText(text);
    }
    const firstComplete = (Date.now() - started) / 1000;
    if (recording) await page.waitForTimeout(2200);
    await expect(send).toBeEnabled();
    await expect(send).toHaveText('Run again');
    await expect(results.locator('textarea')).toBeHidden();
    await page.screenshot({ path: base + '.png' });
    if (recording) {
      await saveWorkbenchCapture(page, base + '.capture.json');
    } else {
      if (lesson === 'http-retries')
        await output.getByLabel('Retry-After').selectOption('6');
      if (lesson === 'conversation-recovery')
        await output.getByLabel('Carrier lookup').selectOption('unavailable');
      await send.click();
      await expect(
        results.getByRole('button', { name: 'Turn 2' }),
      ).toHaveAttribute('aria-pressed', 'true');
      if (lesson === 'http-retries') {
        await expect(output.locator('dd')).toHaveText(['HTTP 429']);
        await expect(output.getByRole('alert')).toContainText('Retry skipped');
      } else {
        await expect(results.locator('.wb-recorded')).toHaveText(/Complete/);
        if (lesson === 'conversation-recovery') {
          await expect(output).toContainText('Unknown');
          await expect(output).not.toContainText('RL-1041');
        }
      }
      await expect(send).toBeEnabled();
    }
    expect(failures).toEqual([]);
    return {
      framework,
      lesson,
      source: 'scripted',
      provider: 'none',
      phases: { firstComplete },
      passed: true,
    };
  } finally {
    const video = page.video();
    await page.close();
    if (video) await video.saveAs(base + '.webm');
  }
}
