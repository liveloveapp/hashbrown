import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { readDoc, SDKS } from '../../src/lib/content';

const examples = resolve(import.meta.dirname, '../../examples/quickstart');

test.each(SDKS)(
  '%s quickstart teaches a complete trusted-component journey',
  (sdk) => {
    const body = readDoc(sdk, ['start', 'quick'])?.body ?? '';

    const afterTitle = body.split(/^# .+$/m)[1]?.trimStart() ?? '';

    expect(afterTitle).not.toMatch(/^<hb-docs-demo\b/);
    expect(body).not.toContain(
      `/video/docs/canonical-workbench-first-plan-${sdk}-result.png`,
    );
    expect(body).toContain('SummaryCard');
    expect(body).toContain('two-step plan');
    expect(body).not.toContain('WelcomeCard');
    expect(body).toContain('OPENAI_API_KEY');
    expect(body).toContain('OPENAI_MODEL=gpt-6-luna');
    expect(body).toContain('/api/chat');
    expect(body).toContain('## Before we start');
    expect(body.indexOf('<hb-workbench lesson="first-plan">')).toBeGreaterThan(
      body.indexOf('## Explore it in the workbench'),
    );
    expect(body).toContain('## If the card does not appear');
    expect(body).not.toContain('UseChatOptions');
    expect(body).not.toContain('## Beyond Chat');
  },
);

test.each(SDKS)(
  '%s introduction leads to generating a trusted component',
  (sdk) => {
    const body = readDoc(sdk, ['start', 'intro'])?.body ?? '';

    expect(body).toContain('two-step plan');
    expect(body).toContain('<hb-workbench lesson="first-plan">');
    expect(body).toContain('start/quick');
    expect(body).not.toContain('Getting started and text generation');
  },
);

test.each(SDKS)(
  '%s quickstart code matches the runnable example files',
  (sdk) => {
    const body = readDoc(sdk, ['start', 'quick'])?.body ?? '';
    const files =
      sdk === 'react'
        ? [
            'src/PlanCard.tsx',
            'src/FirstPlanApp.tsx',
            'src/first-plan-main.tsx',
            'vite.config.ts',
          ]
        : [
            'src/app/plan-card.ts',
            'src/app/first-plan-app.ts',
            'src/app/app.config.ts',
            'src/first-plan-main.ts',
            'proxy.conf.json',
          ];
    const mappings = [
      ...files.map((file) => [
        file.replace('first-plan-main', 'main'),
        `${sdk}/${file}`,
      ]),
      ['server.ts', 'server/server.ts'],
    ];

    for (const [header, file] of mappings) {
      const marker = `<hb-code-example header="${header}">`;
      const section = body.slice(body.indexOf(marker));
      const snippet = section.match(/```[^\n]+\n([\s\S]*?)\n```/)?.[1];

      expect(body, header).toContain(marker);
      expect(snippet?.trim(), header).toBe(
        readFileSync(resolve(examples, file), 'utf8').trim(),
      );
    }
  },
);

test.each(SDKS)(
  '%s fundamentals separates the reusable conversation from the workbench walkthrough',
  (sdk) => {
    const body = readDoc(sdk, ['concept', 'ai-basics'])?.body ?? '';
    const sections = body.split('## Explore it in the workbench');

    expect(sections).toHaveLength(2);
    expect(sections[0]).toContain('book club');
    expect(sections[0]).toMatch(/```(?:tsx|ts)\nimport /);
    expect(sections[1]).toContain('two-step plan');
    expect(sections[1]).toContain('<hb-workbench lesson="conversation">');
    expect(body).toContain('threadId');
    expect(body).toContain('runId');
    expect(body).toContain('page refresh');
    expect(body).not.toContain('retry()');
  },
);

test.each(SDKS)(
  '%s request path and instruction guides use actual canonical evidence',
  (sdk) => {
    const path = readDoc(sdk, ['start', 'how-it-works'])?.body ?? '';
    const instructions =
      readDoc(sdk, ['concept', 'system-instructions'])?.body ?? '';

    expect(path).toContain('<hb-workbench lesson="first-plan">');
    expect(path).toContain('SummaryCard');
    expect(path).toContain('AG-UI');
    expect(path).not.toContain('WelcomeCard');
    expect(instructions).toContain(
      '<hb-workbench lesson="system-instructions">',
    );
    expect(instructions).toContain('provider');
    expect(instructions).toContain('browser');
    expect(instructions).toContain('authorization');
    expect(instructions).toContain('two-step plan');
  },
);

test('both quickstarts scaffold a fresh app and teach an editable, multi-turn plan chat', () => {
  for (const sdk of SDKS) {
    const body = readDoc(sdk, ['start', 'quick'])?.body ?? '';

    expect(body).toContain(
      sdk === 'angular' ? '@angular/cli@22 new' : 'npm create vite',
    );
    expect(body).toContain('aria-label="Conversation"');
    expect(body).toContain('message.content');
    expect(body).toContain('Send message');
    expect(body).toContain('Keep the first step');
    expect(body).toContain('role="alert"');
  }
});

test('component readers can build a chat or try a demo before the first diagram', () => {
  for (const sdk of SDKS) {
    const body = readDoc(sdk, ['concept', 'components'])?.body ?? '';

    const intro = body.split('<hb-diagram')[0];

    expect(intro).toContain(`<hb-next-step link="/docs/${sdk}/start/quick">`);
    expect(intro).toContain(
      `<hb-next-step link="/docs/${sdk}/start/workbench">`,
    );
  }
});

test.each(SDKS)(
  '%s starts with the same chat readers can build and revise',
  (sdk) => {
    const body = readDoc(sdk, ['start', 'quick'])?.body ?? '';
    const intro = body.split('## Before we start')[0];
    const media = 'quickstart-chat-' + sdk;

    expect(intro).toContain('<hb-docs-demo demo="' + media + '">');
    expect(intro).toContain('/quickstart/' + sdk + '.zip');
    expect(body).toContain('public/chat.css');
    expect(body).toContain('href="/chat.css"');
    expect(intro).toContain('#build-with-your-agent');
    expect(intro).toContain('#explore-it-in-the-workbench');
    expect(body).toContain('type="checkbox"');
    expect(body).toContain('Wi-Fi');
    expect(body.match(/<hb-code-example header="Agent prompt/g)).toHaveLength(
      3,
    );
    expect(body).toContain('Share my result');
    expect(body).not.toContain('localStorage.getItem');
    for (const suffix of [
      '.webm',
      '.mp4',
      '-poster.png',
      '.vtt',
      '-transcript.txt',
    ]) {
      const bytes = statSync(
        resolve(examples, '../../public/video/docs', media + suffix),
      ).size;
      expect(bytes).toBeGreaterThan(100);
      expect(bytes).toBeLessThan(suffix === '-poster.png' ? 200000 : 1500000);
    }
    expect(
      statSync(resolve(examples, '../../public/quickstart', sdk + '.zip')).size,
    ).toBeLessThan(250000);
  },
);

test('the downloadable chat uses the site palette and includes its type and artwork offline', () => {
  const css = readFileSync(
    resolve(examples, '../../public/quickstart/chat.css'),
    'utf8',
  );
  const [avatar, wordmark] = ['brand-mark', 'word-mark'].map((name) =>
    readFileSync(
      resolve(examples, '../../public/image/logo', name + '.svg'),
    ).toString('base64'),
  );

  for (const color of ['#774625', '#fbbb52', '#faf9f0', '#1c1917']) {
    expect(css.includes(color)).toBe(true);
  }
  expect(css.includes(wordmark)).toBe(true);
  expect(css.includes(avatar)).toBe(false);
  expect(css.includes('--mascot')).toBe(false);
  expect(css.includes('.planner .question::after')).toBe(true);
  expect(css.includes('.checklist::after')).toBe(true);
  expect(css.includes('Hanken Grotesk')).toBe(true);
  expect(css.includes('data:font/woff2;base64,')).toBe(true);
  expect(css.includes('SIL OPEN FONT LICENSE')).toBe(true);
  expect(css.includes(':focus-visible')).toBe(true);
  expect(css.includes('prefers-reduced-motion')).toBe(true);
  expect(/url\(['"]?https?:/.test(css)).toBe(false);
});

test('Angular renders Retry before reading a failed chat resource', () => {
  const app = readFileSync(
    resolve(examples, 'angular/src/app/first-plan-app.ts'),
    'utf8',
  );

  const error = app.indexOf('@if (chat.error())');
  const success = app.indexOf('@else {', error);

  expect(error).toBeGreaterThan(0);
  expect(app.slice(error, success)).toContain('chat.resendMessages()');
  expect(success).toBeGreaterThan(error);
  expect(app.indexOf('chat.value()')).toBeGreaterThan(success);
});
