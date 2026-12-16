// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assert, expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import type { LessonWorkspace } from '../examples/quickstart/runtime/workbench-results';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

function mount(
  framework: 'react' | 'angular',
  embed: 'live' | 'replay' | null,
  id: string,
  workspace: LessonWorkspace = {},
  standalone: 'live' | 'replay' = 'live',
) {
  const url = location.href;
  history.replaceState(
    null,
    '',
    '?lesson=tools&mode=' + standalone + '#workspace=' + id,
  );
  const host = document.createElement('div');
  document.body.append(host);
  const send = vi.fn();
  const store = createWorkbenchStore();
  const shell = mountWorkbench(
    host,
    store,
    {
      lesson: getWorkbenchLesson('?lesson=tools'),
      framework: framework === 'react' ? 'React' : 'Angular',
      send,
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed },
  );
  const close = () => {
    shell.dispose();
    host.remove();
    history.replaceState(null, '', url);
  };
  onTestFinished(close);
  if (embed === 'replay' || (!embed && standalone === 'replay')) {
    const capture = JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../public/video/docs/canonical-workbench-tools-' +
            framework +
            '-capture.json',
        ),
        'utf8',
      ),
    ) as WorkbenchCapture;
    if (!embed) store.load(capture.events);
    else
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          origin: 'https://hashbrown.dev',
          data: { type: 'hb-workbench:load', version: 1, capture },
        }),
      );
  }
  if (!embed) {
    const id = standalone === 'live' ? '2' : '1';
    shell.navigation({
      currentId: id,
      activeId: id,
      workspace,
      conversations: [],
      create: vi.fn(),
      select: vi.fn(),
    });
  }
  const draft = host.querySelector('textarea');
  assert(draft);
  return {
    host,
    store,
    shell,
    send,
    draft,
    button: (name: string) => {
      const control = Array.from(
        host.querySelectorAll<HTMLButtonElement>(
          '.wb-result-top button, .wb-result-list button',
        ),
      ).find((button) =>
        (button.getAttribute('aria-label') ?? button.textContent).includes(
          name,
        ),
      );
      assert(control);
      return control;
    },
  };
}

test('a framework switch restores the equivalent turn, step and pane from a different capture', () => {
  const id = crypto.randomUUID();
  const react = mount('react', 'replay', id);
  react.button('Turn 2').click();
  react.button('Sends the result').click();
  react.button('Inspect').click();

  window.dispatchEvent(new Event('pagehide'));
  const angular = mount('angular', 'replay', id);

  expect(angular.store.getSnapshot().frame?.turn).toBe(2);
  expect(angular.host.textContent).toContain('Step 3 of 6');
  expect(angular.button('Inspect').getAttribute('aria-pressed')).toBe('true');
  expect(angular.send).not.toHaveBeenCalled();
});

test('only the successor Live iframe receives an unsent draft and it never runs', () => {
  const id = crypto.randomUUID();
  const react = mount('react', 'live', id);
  react.draft.value = 'Private draft';
  react.draft.setSelectionRange(2, 7);

  window.dispatchEvent(new Event('pagehide'));
  const unrelated = mount('angular', 'live', crypto.randomUUID());
  const angular = mount('angular', 'live', id);
  const reused = mount('react', 'live', id);

  expect(unrelated.draft.value).not.toBe('Private draft');
  expect(reused.draft.value).not.toBe('Private draft');
  expect(angular.draft.value).toBe('Private draft');
  expect(angular.draft.selectionStart).toBe(2);
  expect(angular.draft.selectionEnd).toBe(7);
  expect(angular.send).not.toHaveBeenCalled();
  expect(location.href).not.toContain('Private');
  expect(JSON.stringify(localStorage)).not.toContain('Private');
});

test('standalone switches carry a one-time token, never prompt text, and respect an active request', () => {
  const react = mount('react', null, '');
  const link = react.host.querySelector<HTMLAnchorElement>('.wb-sdk a[href]');
  assert(link);
  link.addEventListener('click', (e) => e.preventDefault());
  react.draft.value = 'Draft example';

  link.click();
  const href = link.href;
  const id = new URLSearchParams(new URL(href).hash.slice(1)).get('workspace');
  const angular = mount('angular', null, id ?? '');
  react.store.send('A real run');

  expect(id).toBeTruthy();
  expect(href).not.toContain('Draft');
  expect(angular.draft.value).toBe('Draft example');
  expect(angular.send).not.toHaveBeenCalled();
  expect(link.hasAttribute('href')).toBe(false);
});

test('opening Live in a new tab copies a matching draft from memory and strips the handoff id', async () => {
  const id = crypto.randomUUID();
  const embedded = mount('react', 'live', id);
  embedded.draft.value = 'Only this panel';
  embedded.button('Inspect').click();

  const standalone = mount('react', null, id);
  await vi.waitFor(() =>
    expect(standalone.draft.value).toBe('Only this panel'),
  );

  expect(standalone.button('Inspect').getAttribute('aria-pressed')).toBe(
    'true',
  );
  expect(location.hash).toBe('');
  expect(standalone.send).not.toHaveBeenCalled();
});

test('a late tab handoff cannot clobber an edit', async () => {
  const id = crypto.randomUUID();
  const embedded = mount('react', 'live', id);
  embedded.draft.value = 'Old draft';

  const standalone = mount('react', null, id);
  standalone.draft.value = 'Already editing';
  standalone.draft.dispatchEvent(new Event('input', { bubbles: true }));
  const other = mount('react', null, id);
  await vi.waitFor(() => expect(other.draft.value).toBe('Old draft'));

  expect(standalone.draft.value).toBe('Already editing');
});

test('blocked storage leaves a working lesson and an explicit framework link', () => {
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error('blocked');
  });
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });

  const embedded = mount('angular', 'live', crypto.randomUUID());
  embedded.draft.value = 'Never in URL';
  window.dispatchEvent(new Event('pagehide'));
  const standalone = mount('angular', null, crypto.randomUUID());
  const link =
    standalone.host.querySelector<HTMLAnchorElement>('.wb-sdk a[href]');
  assert(link);
  link.addEventListener('click', (e) => e.preventDefault());
  link.click();

  expect(set).toHaveBeenCalled();
  expect(link.href).toContain('react.html?lesson=tools');
  expect(link.href).not.toContain('Never');
  expect(standalone.send).not.toHaveBeenCalled();
  get.mockRestore();
  set.mockRestore();
});

test('a stale draft is ignored and cleared from tab storage', () => {
  const id = crypto.randomUUID();
  const embedded = mount('angular', 'live', id);
  embedded.draft.value = 'Expired draft';
  window.dispatchEvent(new Event('pagehide'));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);

  const successor = mount('react', 'live', id);

  expect(successor.draft.value).not.toBe('Expired draft');
  expect(JSON.stringify(sessionStorage)).not.toContain('Expired draft');
});

test('an unloaded frame cannot keep answering handoff requests with stale text', async () => {
  const id = crypto.randomUUID();
  const embedded = mount('angular', 'live', id);
  embedded.draft.value = 'Before replacement';
  window.dispatchEvent(new Event('pagehide'));
  const replacement = mount('react', 'live', id);
  replacement.draft.value = 'After replacement';

  const expanded = mount('react', null, id);
  await vi.waitFor(() =>
    expect(expanded.draft.value).toBe('After replacement'),
  );

  expect(expanded.send).not.toHaveBeenCalled();
});

test('an interrupted replay load cannot leave its successor on the final turn', () => {
  const id = crypto.randomUUID();
  sessionStorage.setItem(
    'hb-workbench:handoff:' + id + ':tools:replay',
    JSON.stringify({
      state: { turn: 0, step: 0, pane: 'closed' },
      expires: Date.now() + 30_000,
    }),
  );

  const successor = mount('react', 'replay', id);

  expect(successor.store.getSnapshot().frame?.turn).toBe(1);
  expect(successor.host.textContent).toContain('Step 1 of 6');
});

test('switching from Example also preserves the parked Live draft', () => {
  const react: LessonWorkspace = {};
  const angular: LessonWorkspace = {};
  const live = mount('react', null, '', react);
  live.draft.value = 'Unsaved follow-up';
  const replay = mount('react', null, '', react, 'replay');
  const link = replay.host.querySelector<HTMLAnchorElement>('.wb-sdk a[href]');
  assert(link);
  link.addEventListener('click', (e) => e.preventDefault());

  link.click();
  const id = new URLSearchParams(link.hash.slice(1)).get('workspace');
  mount('angular', null, id ?? '', angular, 'replay');
  const next = mount('angular', null, '', angular);

  expect(next.draft.value).toBe('Unsaved follow-up');
  expect(next.send).not.toHaveBeenCalled();
});

test('switching from Live also preserves the Example cursor', () => {
  const react: LessonWorkspace = {};
  const angular: LessonWorkspace = {};
  const replay = mount('react', null, '', react, 'replay');
  replay.button('Turn 2').click();
  replay.button('Sends the result').click();
  const live = mount('react', null, '', react);
  const link = live.host.querySelector<HTMLAnchorElement>('.wb-sdk a[href]');
  assert(link);
  link.addEventListener('click', (e) => e.preventDefault());

  link.click();
  const id = new URLSearchParams(link.hash.slice(1)).get('workspace');
  const next = mount('angular', null, '', angular, 'replay');
  mount('angular', null, id ?? '', angular);

  expect(next.host.textContent).toContain('Step 3 of 6');
  expect(next.send).not.toHaveBeenCalled();
});
