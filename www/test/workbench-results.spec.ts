// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vitest';
import { within } from '@testing-library/react';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

function mount(
  lessonId: 'tools' | 'prose',
  framework: 'react' | 'angular',
  embedded = true,
) {
  const lesson = getWorkbenchLesson('?lesson=' + lessonId);
  const store = createWorkbenchStore(lessonId === 'tools' ? 'ui' : 'text');
  const capture = JSON.parse(
    readFileSync(
      join(
        __dirname,
        '../public/video/docs/canonical-workbench-' +
          lessonId +
          '-' +
          framework +
          '-capture.json',
      ),
      'utf8',
    ),
  ) as WorkbenchCapture;
  const host = document.createElement('div');
  document.body.append(host);
  const send = vi.fn();
  const shell = mountWorkbench(
    host,
    store,
    {
      lesson,
      framework: framework === 'react' ? 'React' : 'Angular',
      managedChat: lessonId === 'prose',
      send,
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: embedded ? 'replay' : null },
  );
  onTestFinished(() => {
    shell.dispose();
    host.remove();
    vi.useRealTimers();
  });
  store.load(capture.events);
  store.live();
  const ui = within(host);
  return {
    host,
    store,
    send,
    ui,
    shell,
    button: (name: RegExp | string) => ui.getByRole('button', { name }),
  };
}

for (const framework of ['react', 'angular'] as const) {
  test(
    framework +
      ' Tools steps select the real tool, continuation and final proposal without writing state',
    () => {
      const { store, button, send, host } = mount('tools', framework);
      const accepted = store.getSnapshot().application;

      button(/Browser Returns/).click();
      const tool = store.getSnapshot().frame;
      button(/Hashbrown Sends/).click();
      const request = store.getSnapshot().frame;
      button(/Renders the shorter step/).click();
      button(/Compare with turn 1/).click();

      expect(tool?.kind).toBe('tool');
      expect(tool?.turn).toBe(2);
      expect(request?.kind).toBe('request');
      expect(store.getSnapshot().frame?.kind).toBe('complete');
      expect(
        host.querySelector<HTMLElement>('.wb-result-original')?.hidden,
      ).toBe(false);
      expect(host.querySelector('.wb-result-original')?.textContent).toBe(
        accepted.plan?.steps[1],
      );
      expect(store.getSnapshot().application).toBe(accepted);
      expect(send).not.toHaveBeenCalled();
    },
  );

  test(
    framework +
      ' Prose follows the selected turn, citation and Markdown when replaying',
    () => {
      vi.useFakeTimers();
      const { store, button, send, host } = mount('prose', framework);

      button('Turn 1').click();
      const first = store.getSnapshot().frame;
      button('Turn 2').click();
      button('Replay').click();
      const start = store.getSnapshot().frame;
      vi.advanceTimersByTime(20000);

      expect(first?.turn).toBe(1);
      expect(start?.turn).toBe(2);
      expect(start?.json.startsWith('#')).toBe(true);
      expect(start?.json).not.toContain('[^1]');
      expect(store.getSnapshot().frame?.status).toBe('cancelled');
      expect(store.getSnapshot().frame?.citation).toBeUndefined();
      expect(store.getSnapshot().frame?.json).toMatch(/checklist/i);
      expect(host.querySelector('.wb-result-prompt')?.textContent).toBe(
        'Write a step-by-step return checklist for ORD-1041.',
      );
      expect(send).not.toHaveBeenCalled();
    },
  );
}

test('standalone inspection and raw events retain the chosen frame', () => {
  const { store, button, host } = mount('tools', 'react', false);

  button(/Browser Returns/).click();
  const frame = store.getSnapshot().frame;
  button('Inspect').click();
  button('Raw events and inspector').click();
  const rawVisible = !host.querySelector<HTMLElement>('.wb-inspector')?.hidden;
  button('Back to Inspect').click();

  expect(rawVisible).toBe(true);
  expect(store.getSnapshot().frame).toBe(frame);
  expect(button('Inspect').getAttribute('aria-pressed')).toBe('true');
  button('Steps').click();
  expect(button(/Browser Returns/).getAttribute('aria-pressed')).toBe('true');
});

test('turn replay pauses on navigation and never crosses the user acceptance boundary', () => {
  vi.useFakeTimers();
  const { store, button, shell } = mount('tools', 'react');
  button('Turn 1').click();
  button('Replay').click();

  vi.advanceTimersByTime(2000);
  shell.pause();
  const paused = store.getSnapshot().cursor;
  vi.advanceTimersByTime(20000);
  const after = store.getSnapshot().cursor;
  button('Resume').click();
  vi.advanceTimersByTime(20000);

  expect(after).toBe(paused);
  expect(store.getSnapshot().frame?.turn).toBe(1);
  expect(store.getSnapshot().frame?.kind).toBe('complete');
  expect(store.getSnapshot().readOnly).toBe(true);
});

test('standalone Live starts a separate conversation and preserves the recording', () => {
  const { shell, store, button } = mount('tools', 'react', false);
  const create = vi.fn();
  shell.navigation({
    currentId: '1',
    conversations: [{ id: '1', label: 'Recorded' }],
    select: vi.fn(),
    create,
  });

  button('Live').click();

  expect(create).toHaveBeenCalledOnce();
  expect(store.getSnapshot().readOnly).toBe(true);
});

test('a rendered Prose footnote reveals the recorded citation and Markdown', () => {
  const { shell, store, button } = mount('prose', 'angular');
  button('Turn 1').click();
  button(/Matches the footnote/).click();
  const anchor = document.createElement('a');
  anchor.setAttribute('role', 'doc-noteref');
  anchor.textContent = '1';
  shell.live.append(anchor);

  anchor.click();

  expect(store.getSnapshot().frame?.kind).toBe('choose');
  expect(button('Inspect').getAttribute('aria-pressed')).toBe('true');
});

test('arrow shortcuts step through teaching points and shift navigates turns', () => {
  const { store } = mount('tools', 'react');

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  const previous = store.getSnapshot().frame;
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true }),
  );

  expect(previous?.kind).toBe('parsed');
  expect(store.getSnapshot().frame?.turn).toBe(1);
  expect(store.getSnapshot().frame?.payload).toMatchObject({
    type: 'TOOL_CALL_START',
  });
});

test('Source and Inspect keep the selected example step in place', async () => {
  const { button, store, host } = mount('tools', 'react', false);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        files: [
          {
            path: 'react/src/Workbench.tsx',
            html: '<pre><code><span data-line="1">const readContext = useTool({</span></code></pre>',
          },
        ],
      }),
    }),
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  button(/Browser Returns/).click();
  const frame = store.getSnapshot().frame;

  button('Source').click();
  await vi.waitFor(() =>
    expect(host.querySelector('.wb-result-source')?.textContent).toContain(
      'readContext',
    ),
  );
  button('Inspect').click();
  button('Steps').click();

  expect(store.getSnapshot().frame).toBe(frame);
  expect(button(/Browser Returns/).getAttribute('aria-pressed')).toBe('true');
  expect(button('Source').getAttribute('aria-pressed')).toBe('false');
});

test('live runs occupy the same panel from the prompt through step review', () => {
  const { store, host, button, send } = mount('tools', 'react', false);
  store.clear();
  const panel = host.querySelector('.wb-results');
  const composer = panel?.querySelector('textarea');

  button('Send').click();
  store.send('Plan a demo');
  store.record('tool', { name: 'readContext', result: { revision: 0 } });
  const loading = panel?.querySelector('.wb-result-list')?.textContent;
  store.parsed({
    ui: [
      {
        SummaryCard: { props: { title: 'Demo', steps: ['Write', 'Present'] } },
      },
    ],
  });
  store.settle('complete', 'stop');
  button(/Browser Returns/).click();
  const selected = store.getSnapshot().frame;
  button('Latest').click();

  expect(composer).toBeTruthy();
  expect(send).toHaveBeenCalledOnce();
  expect(loading).toContain('Browser');
  expect(selected?.kind).toBe('tool');
  expect(store.getSnapshot().cursor).toBeNull();
  expect(host.querySelector('.wb-results')).toBe(panel);
  expect(composer?.disabled).toBe(false);
});

test('expanding the event log leaves the preview and steps mounted and visible', () => {
  const { host, button } = mount('prose', 'angular', false);
  const preview = host.querySelector('.wb-result-preview');

  button('Inspect').click();
  button('Raw events and inspector').click();

  expect(preview?.closest('[hidden]')).toBeNull();
  expect(host.querySelector('.wb-results .wb-inspector')).toBeTruthy();
});

for (const sdk of ['react', 'angular'] as const) {
  for (const lesson of ['tools', 'prose'] as const) {
    test(
      sdk +
        ' ' +
        lesson +
        ' follows teaching snippets during playback without replacing the code block',
      { timeout: 30000 },
      async () => {
        const { highlightWorkbenchSource } =
          await import('../src/lib/workbench-source-files');
        const data = await highlightWorkbenchSource(lesson, sdk);
        const { button, host } = mount(lesson, sdk, false);
        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({ ok: true, json: async () => data }),
        );
        onTestFinished(() => {
          vi.unstubAllGlobals();
        });
        button('Source').click();
        await vi.waitFor(() =>
          expect(host.querySelector('.wb-result-file pre')).toBeTruthy(),
        );
        const file = host.querySelector('.wb-result-file pre');
        const focus = () =>
          Array.from(host.querySelectorAll('.wb-source-hit'))
            .map((line) => line.textContent)
            .join('\n');

        vi.useFakeTimers();
        button('Replay').click();
        const first = focus();
        vi.advanceTimersByTime(1800);
        const second = focus();
        vi.advanceTimersByTime(20000);

        expect(first).toContain(
          lesson === 'tools'
            ? 'readContext'
            : sdk === 'react'
              ? 'useChat('
              : 'chatResource(',
        );
        expect(second).toContain(
          lesson === 'tools' ? 'handler: async' : 'message.content',
        );
        expect(focus()).toContain(
          lesson === 'tools'
            ? sdk === 'react'
              ? 'PlanCard'
              : 'app-plan-card'
            : 'isComplete',
        );
        expect(host.querySelector('.wb-result-file pre')).toBe(file);
        expect(
          host.querySelector('.wb-result-preview')?.textContent,
        ).not.toContain('Preview');
      },
    );
  }
}
test('Inspect marks the tool name and the actual Markdown reference at their steps', () => {
  const tools = mount('tools', 'react', false);
  const prose = mount('prose', 'angular', false);

  tools.button(/Calls readContext/).click();
  prose.button('Turn 1').click();
  prose.button(/Adds a footnote/).click();
  tools.button('Inspect').click();
  prose.button('Inspect').click();

  expect(
    tools.host.querySelector('.wb-result-inspect mark')?.textContent,
  ).toContain('readContext');
  expect(prose.host.querySelector('.wb-result-inspect mark')?.textContent).toBe(
    '[^1]',
  );
});

test('Prose finishes on rendering code when a custom answer has no footnote', async () => {
  const { resultSteps } =
    await import('../examples/quickstart/runtime/workbench-result-steps');
  const store = createWorkbenchStore('text');
  const request = store.send('How does a rainbow form?');

  store.recordRecipe(
    { kind: 'text', markdown: '# Rainbows\n\nLight bends.' },
    request.id,
  );
  store.settle('complete', 'stop');
  const { events, turn } = store.getSnapshot();
  const steps = resultSteps(events, turn, 'prose', 'React');

  expect(steps.at(-1)?.focus).toBe('render');
  expect(steps.map((step) => step.focus)).not.toContain('citation');
});

test('Live Inspect starts with the real context and defers the hidden raw timeline during streaming', () => {
  const { host, store, button } = mount('tools', 'react', false);
  store.clear();
  button('Inspect').click();
  const initial = host.querySelector('.wb-result-inspect pre')?.textContent;
  const timeline = host.querySelector('.wb-events');

  store.send('Plan an herb garden');
  store.record('tool', {
    name: 'readContext',
    result: { revision: 0, plan: null },
  });
  const hidden = timeline?.childElementCount;
  button('Raw events and inspector').click();

  expect(JSON.parse(initial ?? 'null')).toEqual(
    store.getSnapshot().application,
  );
  expect(hidden).toBe(0);
  expect(timeline?.childElementCount).toBeGreaterThan(0);
});

test('the player swaps steps for Inspect in place, with turns in the same header', () => {
  const { host, button, store } = mount('tools', 'react', false);
  const header = host.querySelector('.wb-result-top');
  const rail = host.querySelector<HTMLElement>('.wb-result-rail');

  button('Turn 1').click();
  const start = store.getSnapshot().cursor;
  button('Inspect').click();

  expect(header?.contains(button('Turn 1'))).toBe(true);
  expect(header?.contains(button('Inspect'))).toBe(true);
  expect(rail?.hidden).toBe(true);
  expect(store.getSnapshot().cursor).toBe(start);
  expect(
    host
      .querySelector('.wb-result-footer [aria-current="step"]')
      ?.getAttribute('aria-label'),
  ).toBe('Step 1 of 6');
});

test('Live opens with a focused excerpt and full files remain available on demand', async () => {
  const { highlightWorkbenchSource } =
    await import('../src/lib/workbench-source-files');
  const data = await highlightWorkbenchSource('tools', 'react');
  const { host, store, button } = mount('tools', 'react', false);
  store.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => data }),
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  button('Source').click();
  await vi.waitFor(() =>
    expect(host.querySelector('.wb-source-hit')).toBeTruthy(),
  );
  const excerpt = host.querySelector('.wb-result-file')?.textContent ?? '';
  button('Full file').click();

  expect(excerpt).toContain('useTool(');
  expect(excerpt.split('\n').length).toBeLessThan(20);
  expect(host.querySelector('.wb-result-file')?.textContent).toContain(
    'WorkbenchConversation',
  );
});

test('Tools shows the call and its returned state before the first plan exists', () => {
  const { button, host } = mount('tools', 'react', false);
  button('Turn 1').click();

  const activity = () => host.querySelector('.wb-result-activity')?.textContent;
  const call = activity();
  button('Inspect').click();
  const payload = host.querySelector('.wb-result-inspect pre')?.textContent;
  button('Next step').click();

  expect(call).toContain('readContext()');
  expect(payload).toContain('TOOL_CALL_START');
  expect(payload).not.toContain('toolCallId');
  expect(activity()).toContain('Revision 0');
});

for (const lesson of ['tools', 'prose'] as const) {
  test(
    lesson +
      ' turn selection after playback starts at step one and stays there',
    () => {
      vi.useFakeTimers();
      const { button, host, store } = mount(lesson, 'react');
      button('Turn 1').click();
      button('Replay').click();
      vi.advanceTimersByTime(20000);
      const counter = () =>
        host.querySelector('.wb-result-footer > span')?.textContent;
      const end = counter();

      button('Turn 2').click();
      vi.advanceTimersByTime(20000);

      expect(end).toBe('Step 6 of 6');
      expect(store.getSnapshot().frame?.turn).toBe(2);
      expect(counter()).toBe(
        lesson === 'tools' ? 'Step 1 of 6' : 'Step 1 of 4',
      );
      if (lesson === 'tools') {
        expect(host.querySelector('.wb-result-saved')?.textContent).toContain(
          'Saved plan',
        );
        button(/Renders the shorter step/).click();
        expect(
          host.querySelector<HTMLElement>('.wb-result-saved')?.hidden,
        ).toBe(true);
      }
    },
  );
}

test('selecting a turn reads the first step from the current capture after reload', () => {
  const { button, store } = mount('tools', 'react');
  const { events } = store.getSnapshot();
  const shorter = events.filter(
    (event) => event.turn !== 1 || event.kind !== 'parsed',
  );
  store.load(shorter);

  button('Turn 2').click();

  expect(store.getSnapshot().frame?.turn).toBe(2);
  expect(store.getSnapshot().frame?.payload).toMatchObject({
    type: 'TOOL_CALL_START',
  });
});

test('a turn switch cancels playback from the raw events player', () => {
  vi.useFakeTimers();
  const { button, host, store } = mount('tools', 'angular', false);
  button('Turn 1').click();
  button('Inspect').click();
  button('Raw events and inspector').click();
  host.querySelector<HTMLButtonElement>('.wb-play')?.click();
  button('Back to Inspect').click();

  button('Turn 2').click();
  vi.advanceTimersByTime(60000);

  expect(store.getSnapshot().frame?.turn).toBe(2);
  expect(store.getSnapshot().frame?.payload).toMatchObject({
    type: 'TOOL_CALL_START',
  });
});

test('the replay bubble identifies the sender accessibly without a visible byline', () => {
  const { host, button, ui } = mount('tools', 'react');

  button('Turn 1').click();

  expect(ui.getByRole('group', { name: 'Your message' }).textContent).toBe(
    'Turn this idea into a two-step plan: show how a model renders trusted UI.',
  );
  expect(host.textContent).not.toContain('You sent');
});

for (const sdk of ['react', 'angular'] as const) {
  test(
    sdk + ' uses the same actor icons for replay steps and the live outline',
    () => {
      const { host, store } = mount('tools', sdk, false);
      const glyphs = (selector: string) =>
        Array.from(host.querySelectorAll(selector + ' .wb-icon')).map(
          (el) => el.getAttribute('src') ?? el.getAttribute('data-icon'),
        );
      const steps = glyphs('.wb-result-list');

      store.clear();

      const renderer = '/' + sdk + '.svg';
      expect(steps).toEqual([
        'model',
        'browser',
        '/hashbrown.svg',
        'model',
        '/hashbrown.svg',
        renderer,
      ]);
      expect(glyphs('.wb-result-pending')).toEqual([
        'model',
        'browser',
        '/hashbrown.svg',
        renderer,
      ]);
      expect(
        host.querySelectorAll('.wb-result-rail img:not([alt=""])'),
      ).toHaveLength(0);
    },
  );
}

test('send motion runs only on fresh replay and stops when interrupted', () => {
  vi.useFakeTimers();
  const { host, button } = mount('prose', 'angular');
  const ask = host.querySelector<HTMLElement>('.wb-result-ask') as HTMLElement;
  const cancel = vi.fn();
  const animate = vi.fn().mockReturnValue({ cancel });
  ask.animate = animate;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: no-preference)',
  }));
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  button('Turn 1').click();
  button('Replay').click();
  button('Pause').click();
  button('Resume').click();
  button('Next step').click();
  button('Turn 2').click();

  expect(animate).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledOnce();
});

test('reduced motion skips send motion without delaying playback', () => {
  vi.useFakeTimers();
  const { host, button } = mount('tools', 'react');
  const ask = host.querySelector<HTMLElement>('.wb-result-ask') as HTMLElement;
  const animate = vi.fn();
  ask.animate = animate;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });

  button('Replay').click();
  vi.advanceTimersByTime(1800);

  expect(animate).not.toHaveBeenCalled();
  expect(host.querySelector('.wb-result-footer > span')?.textContent).toBe(
    'Step 2 of 6',
  );
});

test('Tools and Prose start with the model and end at the selected renderer', async () => {
  const { isGuidedLesson } =
    await import('../examples/quickstart/runtime/workbench-guided-lessons');
  const { resultSteps } =
    await import('../examples/quickstart/runtime/workbench-result-steps');

  for (const lesson of ['tools', 'prose'] as const) {
    expect(isGuidedLesson(lesson)).toBe(true);
    for (const sdk of ['react', 'angular'] as const) {
      const { store } = mount(lesson, sdk);
      const framework = sdk === 'react' ? 'React' : 'Angular';
      const { events } = store.getSnapshot();
      const steps = resultSteps(events, 1, lesson, framework);

      expect(steps[0].actor).toBe('Model');
      expect(steps.at(-1)?.actor).toBe(framework);
      expect(steps.every((step) => step.focus !== 'prompt')).toBe(true);
    }
  }
  expect(isGuidedLesson(undefined)).toBe(false);
});

test('Inspect follows the selected reference in a reply with multiple footnotes', () => {
  const { store, button, host } = mount('prose', 'react');
  const events = store
    .getSnapshot()
    .events.filter((frame) => frame.turn === 1)
    .map((frame) => {
      const prefix = 'Other reference[^other].\n\n';
      return {
        ...frame,
        json: frame.json ? prefix + frame.json : '',
        recipe:
          frame.recipe?.kind === 'text'
            ? { ...frame.recipe, markdown: prefix + frame.recipe.markdown }
            : frame.recipe,
      };
    });
  store.load(events);
  store.live();

  button('Inspect').click();

  expect(host.querySelector('.wb-result-inspect mark')?.textContent).toBe(
    '[^1]',
  );
});

test('Live recovery offers setup before the first observable operation', () => {
  const host = document.createElement('div');
  const store = createWorkbenchStore('workflow');
  const shell = mountWorkbench(
    host,
    store,
    {
      lesson: getWorkbenchLesson('?lesson=production-recovery'),
      framework: 'Angular',
      managedChat: true,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: 'live' },
  );
  onTestFinished(() => shell.dispose());

  store.recordProduction({
    threadId: '',
    disposition: 'unread',
    application: null,
    busy: false,
    operation: 'Create a thread',
    error: '',
  });

  const ui = within(host);
  expect(ui.queryByRole('button', { name: 'Replay' })).toBeNull();
  expect(ui.queryByText('Recorded state')).toBeNull();
  expect(
    ui.getByText(/Attach the thread/, { selector: '.wb-result-pending' }),
  ).toBeTruthy();
});

test('QuickJS has no empty chat composer while waiting for a script', () => {
  const host = document.createElement('div');
  const store = createWorkbenchStore('text');

  const shell = mountWorkbench(
    host,
    store,
    {
      lesson: getWorkbenchLesson('?lesson=javascript-runtime'),
      framework: 'React',
      managedChat: true,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: 'live' },
  );
  onTestFinished(() => shell.dispose());

  expect(host.querySelector<HTMLElement>('.wb-result-compose')?.hidden).toBe(
    true,
  );
});

test('recorded cards show each title and saved revision only once', () => {
  const host = document.createElement('div');
  const store = createWorkbenchStore('ui');
  const shell = mountWorkbench(
    host,
    store,
    {
      lesson: getWorkbenchLesson('?lesson=generative-ui'),
      framework: 'React',
      managedChat: true,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: 'replay' },
  );
  onTestFinished(() => shell.dispose());
  const capture = JSON.parse(
    readFileSync(
      join(
        __dirname,
        '../public/video/docs/canonical-workbench-ui-react-capture.json',
      ),
      'utf8',
    ),
  ) as WorkbenchCapture;

  store.load(capture.events);
  const saved = host.querySelector<HTMLElement>('.wb-result-saved');
  const initial = capture.events.findIndex(
    (event) => event.kind === 'parsed' && event.props?.title,
  );
  store.seek(initial);
  const titleRepeated = saved?.hidden === false;
  store.seek(capture.events.findIndex((event) => event.kind === 'accept'));

  expect(initial).toBeGreaterThan(0);
  expect(titleRepeated).toBe(false);
  expect(saved?.hidden).toBe(true);
});

test('Live setup controls replace the welcome panel before the first turn', () => {
  const host = document.createElement('div');
  const store = createWorkbenchStore('workflow');
  const shell = mountWorkbench(
    host,
    store,
    {
      lesson: getWorkbenchLesson('?lesson=activities'),
      framework: 'React',
      managedChat: true,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: 'live' },
  );
  onTestFinished(() => shell.dispose());

  store.recordWorkflow({
    state: { planTitle: 'Demo', status: 'idle' },
    messages: [],
    isLoading: false,
    isResuming: false,
  });

  expect(host.querySelector<HTMLElement>('.wb-result-welcome')?.hidden).toBe(
    true,
  );
  expect(host.querySelector<HTMLElement>('.wb-result-reply')?.hidden).toBe(
    false,
  );
  expect(host.querySelector<HTMLElement>('.wb-result-footer')?.hidden).toBe(
    true,
  );
});

for (const id of ['decisions', 'ui-selection'] as const) {
  test(id + ' gives the application plan the whole Live result pane', () => {
    const lesson = getWorkbenchLesson('?lesson=' + id);
    const host = document.createElement('div');
    const store = createWorkbenchStore(lesson.format);

    const shell = mountWorkbench(
      host,
      store,
      {
        lesson,
        framework: 'React',
        managedChat: true,
        send: vi.fn(),
        stop: vi.fn(),
        reset: vi.fn(),
      },
      { embed: 'live' },
    );
    onTestFinished(() => shell.dispose());

    expect(host.querySelector<HTMLElement>('.wb-result-welcome')?.hidden).toBe(
      true,
    );
    expect(host.querySelector<HTMLElement>('.wb-result-reply')?.hidden).toBe(
      false,
    );
  });
}

for (const lesson of ['tool-grouping', 'subagents', 'http-retries'] as const) {
  test(
    lesson +
      ' identifies scripted input before a run, during Live, and on replay',
    () => {
      const host = document.createElement('div');
      const store = createWorkbenchStore('text', { scripted: true });
      const shell = mountWorkbench(host, store, {
        lesson: getWorkbenchLesson('?lesson=' + lesson),
        framework: 'React',
        managedChat: true,
        send: vi.fn(),
        stop: vi.fn(),
        reset: vi.fn(),
      });
      onTestFinished(() => shell.dispose());
      const ui = within(host);

      expect(ui.getByText(/Scripted (AG-UI|HTTP)/)).toBeDefined();
      store.send('Explain the returns policy.');
      store.record('request', { attempt: 1, input: { runId: 'r' } });
      expect(ui.getByText(/Scripted (AG-UI|HTTP)/)).toBeDefined();
      const frames = store.getSnapshot().events;
      store.settle('cancelled');
      store.load(frames);

      expect(ui.getByText(/Scripted (AG-UI|HTTP)/)).toBeDefined();
      expect(host.querySelector('.wb-result-prompt')?.textContent).toBe(
        'Explain the returns policy.',
      );
    },
  );
}

test('an embedded player groups Source with Inspect and Steps', () => {
  const { host } = mount('prose', 'react');

  const views = host.querySelector('.wb-result-views');

  expect(views?.textContent).toBe('StepsInspectSource');
});

test('returning from raw events keeps the current inspection active', () => {
  const { button, store } = mount('tools', 'angular');
  button('Inspect').click();
  const frame = store.getSnapshot().frame;

  button('Raw events and inspector').click();
  button('Back to Inspect').click();

  expect(button('Inspect').getAttribute('aria-pressed')).toBe('true');
  expect(store.getSnapshot().frame).toBe(frame);
});

test('local validation opens the captured arguments instead of an empty request list', () => {
  const lesson = getWorkbenchLesson('?lesson=schema-interop');
  const store = createWorkbenchStore('text', { scripted: true });
  const host = document.createElement('div');
  document.body.append(host);
  onTestFinished(() => host.remove());
  const shell = mountWorkbench(host, store, {
    lesson,
    framework: 'React',
    managedChat: true,
    send: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  });
  onTestFinished(() => shell.dispose());
  const capture = JSON.parse(
    readFileSync(
      join(
        __dirname,
        '../public/video/docs/canonical-workbench-schema-interop-react-capture.json',
      ),
      'utf8',
    ),
  ) as WorkbenchCapture;
  const ui = within(host);

  store.load(capture.events);
  ui.getByRole('button', { name: /Rejects another order/ }).click();
  ui.getByRole('button', { name: 'Inspect' }).click();
  ui.getByRole('button', { name: 'Raw events and inspector' }).click();

  expect(ui.queryByRole('tab', { name: 'Requests' })).toBeNull();
  expect(host.querySelector('.wb-inspection')?.textContent).toContain(
    'ORD-1099',
  );
});

for (const framework of ['react', 'angular'] as const) {
  test(
    framework + ' Prose exposes the exact unfinished Markdown on cancellation',
    () => {
      const { store, button, host } = mount('prose', framework);

      button(/Request cancelled/).click();
      button('Inspect').click();

      expect(host.querySelector('.wb-result-inspect pre')?.textContent).toBe(
        store.getSnapshot().frame?.json,
      );
      expect(host.querySelector('.wb-result-inspect')?.textContent).toContain(
        'Partial Markdown',
      );
    },
  );
}

test('opening raw details jumps to the selected continuation request or response event', () => {
  const { button, host } = mount('tools', 'react');
  const selected = () =>
    host.querySelector('.wb-requests [role="tab"][aria-selected="true"]')
      ?.textContent;

  button(/Hashbrown Sends/).click();
  button('Inspect').click();
  button('Raw events and inspector').click();

  expect(selected()).toBe('Request');
  button('Back to Inspect').click();
  button('Next step').click();
  button('Raw events and inspector').click();

  expect(selected()).toMatch(/^Response/);
  expect(host.querySelector('.wb-requests-event-raw')?.textContent).toContain(
    'TEXT_MESSAGE',
  );
});

test('keyboard users can exit raw details without tabbing through covered player controls', () => {
  const { button, host } = mount('tools', 'react');
  button('Inspect').click();
  const opener = button('Raw events and inspector');

  opener.click();
  const grid = host.querySelector<HTMLElement>('.wb-result-grid');
  const blocked = grid?.inert;
  button('Back to Inspect').dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }),
  );

  expect(blocked).toBe(true);
  expect(grid?.inert).toBe(false);
  expect(document.activeElement).toBe(opener);
  expect(opener.getAttribute('aria-expanded')).toBe('false');
});
