import { expect, type Page } from '@playwright/test';
import { workbenchRunChoice } from '../../examples/quickstart/runtime/workbench-lesson-prompts';
import type { WorkbenchLesson } from '../../examples/quickstart/runtime/workbench-lessons';

/** Walk the same public player a reader opens, without permitting a Live API request. */
export async function verifyGuidedWorkbench(
  page: Page,
  origin: string,
  lesson: WorkbenchLesson,
  framework: string,
) {
  const failures: string[] = [];
  let live = false;
  const errors = (error: Error) => failures.push(error.message);
  page.on('pageerror', errors);
  const block = async (route: import('@playwright/test').Route) => {
    const request = route.request();
    if (
      live &&
      lesson.id === 'debugging' &&
      request.method() === 'POST' &&
      request.url() === origin + lesson.endpoint + '?demoDenied=1'
    )
      return route.fulfill({
        status: 403,
        headers: { 'X-Workbench-Source': 'demo-failure' },
        json: { error: 'Demo denial' },
      });
    if (
      live &&
      (lesson.id === 'public-endpoint' || lesson.id === 'server-threads') &&
      request.method() === 'GET' &&
      new URL(request.url()).pathname === '/api/workbench/server/session'
    )
      return route.continue();
    failures.push(route.request().url());
    await route.abort();
  };
  await page.route('**/api/**', block);
  try {
    await page.setViewportSize({ width: 1360, height: 840 });
    await page.goto(origin + '/' + framework + '.html?lesson=' + lesson.id);
    const panel = page.locator('.wb-results:visible');
    const play = panel.locator('.wb-result-play');
    await expect(play).toHaveText('Replay', { timeout: 15000 });
    await expect(
      panel.locator('.wb-result-list button').first(),
    ).toHaveAttribute('aria-pressed', 'true');
    const header = panel.locator('.wb-result-top');
    await header.getByRole('button', { name: 'Source', exact: true }).click();
    await expect(panel.locator('.wb-source-hit').first()).toBeVisible({
      timeout: 15000,
    });
    const report = await panel.evaluate(async (root) => {
      const get = (selector: string) => {
        const el = root.querySelector<HTMLElement>(selector);
        if (!el) throw new Error('Missing ' + selector);
        return el;
      };
      const buttons = Array.from(
        root.querySelectorAll<HTMLButtonElement>('.wb-result-turns button'),
      );
      const y = get('.wb-result-footer').getBoundingClientRect().top;
      let count = 0;
      const problems: string[] = [];
      for (const [i, button] of buttons.entries()) {
        if (buttons.length > 1) button.click();
        if (
          get('.wb-result-list button').getAttribute('aria-pressed') !== 'true'
        )
          problems.push('Turn did not start at step one');
        const steps = root.querySelectorAll('.wb-result-list button').length;
        for (let j = 0; j < steps; j++) {
          if (j) get('[aria-label="Next step"]').click();
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
          const at = i + 1 + '/' + (j + 1);
          if (get('.wb-result-footer').getBoundingClientRect().top !== y)
            problems.push('Moved footer ' + at);
          if (
            !root
              .querySelector('.wb-result-source .wb-source-hit')
              ?.textContent?.trim()
          )
            problems.push('Missing source ' + at);
          if (
            !get('.wb-result-footer > span').textContent?.startsWith(
              'Step ' + (j + 1) + ' of',
            )
          )
            problems.push('Wrong step ' + at);
          const example = get('.wb-result-file');
          if (
            !example.classList.contains('is-excerpt') ||
            /lesson\.id|store\.record|\bWorkbenchSession\b/.test(
              example.textContent ?? '',
            )
          ) {
            problems.push('Expected isolated teaching code ' + at);
          }
          count++;
        }
      }
      return { count, problems };
    });
    expect(report.problems, framework + '/' + lesson.id).toEqual([]);
    expect(report.count).toBeGreaterThan(1);
    await header.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(panel.locator('.wb-result-inspect pre')).not.toBeEmpty();
    await expect(panel.locator('.wb-result-rail')).toBeHidden();
    await header.getByRole('button', { name: 'Steps', exact: true }).click();
    await page.setViewportSize({ width: 320, height: 700 });
    const overflow = await panel.evaluate((root) =>
      [
        root,
        ...root.querySelectorAll(
          '.wb-result-top,.wb-result-footer,.wb-result-grid',
        ),
      ].map((el) => el.scrollWidth - el.clientWidth),
    );
    expect(
      Math.max(...overflow),
      framework + '/' + lesson.id + ' at 320px',
    ).toBeLessThanOrEqual(1);
    if (
      [
        'tools',
        'ui-chatbot',
        'local-models',
        'generative-ui',
        'streaming',
      ].includes(lesson.id)
    ) {
      const before = await play.boundingBox();
      const content = panel.locator('.wb-result-content');
      const advance = async (name: 'Next step' | 'Previous step') => {
        await panel.getByRole('button', { name }).click();
        // Wait for the framework to replace the old list before asserting on it.
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            ),
        );
      };
      const lastItem = content.locator('.wb-summary li:visible').last();
      if (lesson.id === 'generative-ui' || lesson.id === 'streaming') {
        const turn =
          lesson.id === 'streaming' && framework === 'angular' ? 2 : 1;
        await panel
          .getByRole('button', { name: 'Turn ' + turn, exact: true })
          .click();
        for (let step = 2; step <= 6; step++) {
          await advance('Next step');
          if (step >= 5) await expect(lastItem).toBeInViewport({ ratio: 0.99 });
        }
        await advance('Previous step');
      } else {
        await advance('Previous step');
        await advance('Next step');
      }
      await expect(lastItem).toBeInViewport({ ratio: 0.99 });
      expect((await play.boundingBox())?.y).toBe(before?.y);
      await content.hover();
      await page.mouse.wheel(0, -600);
      await expect
        .poll(() => content.evaluate((element) => element.scrollTop))
        .toBe(0);
      await header
        .getByRole('button', { name: 'Inspect', exact: true })
        .click();
      await header.getByRole('button', { name: 'Steps', exact: true }).click();
      expect(await content.evaluate((element) => element.scrollTop)).toBe(0);
    }
    await panel.getByRole('button', { name: 'Replay', exact: true }).click();
    await panel.getByRole('button', { name: 'Pause', exact: true }).click();
    // Live setup must survive hiding the SDK client and returning to it.
    await page.setViewportSize({ width: 1360, height: 840 });
    const choice = workbenchRunChoice(lesson.id);
    if (!choice) {
      await expect(header.locator('.wb-result-modes')).toHaveCount(0);
      expect(failures).toEqual([]);
      return report.count;
    }
    const mode = async (name: 'Live' | 'Scenarios' | 'Example') => {
      const button = header.getByRole('button', { name, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    };
    live = true;
    await mode(choice);
    await header.getByRole('button', { name: 'Source', exact: true }).click();
    await expect(panel.locator('.wb-source-hit').first()).toBeVisible();
    await mode('Example');
    await expect(panel.locator('.wb-source-hit').first()).toBeVisible();
    await mode(choice);
    await header.getByRole('button', { name: 'Steps', exact: true }).click();
    if (lesson.id === 'debugging') {
      await page.setViewportSize({ width: 320, height: 700 });
      const send = panel.getByRole('button', { name: 'Send', exact: true });
      const prompt = panel.getByRole('textbox', { name: 'Your message' });
      await send.click();
      await expect(panel).toHaveClass(/has-reply/);
      await send.evaluate((button) => button.blur());
      expect((await prompt.boundingBox())?.width).toBeGreaterThan(130);
      expect((await send.boundingBox())?.height).toBeLessThanOrEqual(48);
      await expect(
        panel
          .locator('.wb-result-evidence')
          .getByText(/Turn off “Deny requests/),
      ).toBeInViewport({ ratio: 0.99 });
      const denial = panel.getByRole('checkbox', { name: 'Demo denial' });
      await denial.uncheck();
      await expect(denial).not.toBeChecked();
      await prompt.focus();
      await denial.check();
      await expect(denial).toBeChecked();
    } else if (lesson.id === 'production-recovery') {
      await expect(play).toBeHidden();
      await expect(
        panel.getByRole('button', { name: 'Create server thread' }),
      ).toBeEnabled();
      await expect(
        panel.getByRole('textbox', { name: 'Thread ID' }),
      ).toBeEnabled();
    } else if (lesson.id === 'local-models') {
      await expect(
        panel.getByRole('button', { name: 'Prepare model' }),
      ).toBeVisible();
    } else if (lesson.id === 'agent-decisions') {
      await page.setViewportSize({ width: 320, height: 700 });
      const prompt = panel.getByRole('textbox', { name: 'Your message' });
      await expect(prompt).toHaveValue(/\S/);
      const overflow = await prompt.evaluate(async (field) => {
        await document.fonts.ready;
        return field.scrollHeight - field.clientHeight;
      });
      expect(
        overflow,
        framework + ' routing prompt at 320px',
      ).toBeLessThanOrEqual(1);
    }
    expect(failures).toEqual([]);
    return report.count;
  } finally {
    page.off('pageerror', errors);
    await page.unroute('**/api/**', block);
  }
}
