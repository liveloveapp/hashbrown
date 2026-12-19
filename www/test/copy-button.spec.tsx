// @vitest-environment jsdom
import posthog from 'posthog-js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { expect, test, vi } from 'vitest';
import { CopyButton } from '../src/components/CopyButton';
import { getToasts, toastService } from '../src/components/toast/toast-service';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn(), init: vi.fn() } }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];

/** Undo the previous test: unmount, restore globals, clear toasts and DOM. */
function reset() {
  act(() => mounted.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  toastService.dismissAll();
  vi.mocked(posthog.capture).mockReset();
  window.history.replaceState(null, '', '/');
  document.body.replaceChildren();
}

/** Render a code example with `code` as its content and a copy button. */
function mount(code: string, language?: string) {
  const example = document.createElement('div');
  example.dataset.component = 'code-example';
  const content = document.createElement('div');
  content.dataset.content = '';
  content.textContent = code;
  const container = document.createElement('div');
  example.replaceChildren(container, content);
  document.body.replaceChildren(example);
  const root = createRoot(container);
  mounted.push(root);
  act(() => root.render(<CopyButton language={language} />));
  return document.querySelector<HTMLButtonElement>(
    'button[aria-label="Copy code to clipboard"]',
  );
}

/** Like `mount`, with a highlighted `pre` carrying `data-language`. */
function mountHighlighted(code: string, language: string) {
  const button = mount(code);
  const pre = document.createElement('pre');
  pre.dataset.language = language;
  document.querySelector('[data-component="code-example"]')?.appendChild(pre);
  return button;
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  const mock = vi.fn(writeText);
  vi.stubGlobal('navigator', { clipboard: { writeText: mock } });
  return mock;
}

test('copies the code and shows a top-center success toast', async () => {
  reset();
  const writeText = stubClipboard(async () => undefined);
  const button = mount('const x = 1;');

  await act(async () => button?.click());

  expect(writeText).toHaveBeenCalledWith('const x = 1;');
  expect(
    getToasts().map(({ message, type, position }) => ({
      message,
      type,
      position,
    })),
  ).toEqual([
    {
      message: 'Code copied to clipboard',
      type: 'success',
      position: 'top-center',
    },
  ]);
});

test('logs a failed copy and shows no toast', async () => {
  reset();
  const error = new Error('denied');
  stubClipboard(async () => {
    throw error;
  });
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {
    // Silence the expected log.
  });
  const button = mount('const x = 1;');

  await act(async () => button?.click());

  expect(consoleError).toHaveBeenCalledWith('Copy failed', error);
  expect(getToasts()).toEqual([]);
});

test('does nothing when there is no code to copy', async () => {
  reset();
  const writeText = stubClipboard(async () => undefined);
  const button = mount('');

  await act(async () => button?.click());

  expect(writeText).not.toHaveBeenCalled();
  expect(getToasts()).toEqual([]);
});

function codeCopies() {
  return vi
    .mocked(posthog.capture)
    .mock.calls.filter(([event]) => event === 'docs:code_copied')
    .map(([, props]) => props);
}

test('copy button tracks docs:code_copied with pathname, framework and language', async () => {
  reset();
  window.history.replaceState(null, '', '/docs/react/start/intro?q=1#install');
  stubClipboard(async () => undefined);
  const button = mount('const x = 1;', 'tsx');

  await act(async () => button?.click());

  expect(codeCopies()).toEqual([
    {
      source_page: '/docs/react/start/intro',
      pathname: '/docs/react/start/intro',
      framework: 'react',
      language: 'tsx',
    },
  ]);
});

test('copy button reports an unknown language when none is passed', async () => {
  reset();
  window.history.replaceState(null, '', '/docs/angular/start/intro');
  stubClipboard(async () => undefined);
  const button = mount('const x = 1;');

  await act(async () => button?.click());

  expect(codeCopies()).toEqual([
    {
      source_page: '/docs/angular/start/intro',
      pathname: '/docs/angular/start/intro',
      framework: 'angular',
      language: 'unknown',
    },
  ]);
});

test('copy button resolves the language from the highlighted pre at click time', async () => {
  reset();
  window.history.replaceState(null, '', '/docs/react/start/intro');
  stubClipboard(async () => undefined);
  const button = mountHighlighted('const x = 1;', 'typescript');

  await act(async () => button?.click());

  expect(codeCopies().map((props) => props?.language)).toEqual(['typescript']);
});

test('copy button reports text for a plain highlighted block', async () => {
  reset();
  window.history.replaceState(null, '', '/docs/react/start/intro');
  stubClipboard(async () => undefined);
  const button = mountHighlighted('plain words', 'text');

  await act(async () => button?.click());

  expect(codeCopies().map((props) => props?.language)).toEqual(['text']);
});

test('copy button does not track copies outside the docs', async () => {
  reset();
  window.history.replaceState(null, '', '/blog/post');
  stubClipboard(async () => undefined);
  const button = mount('const x = 1;', 'ts');

  await act(async () => button?.click());

  expect(codeCopies()).toEqual([]);
});

test('copy button does not track failed copies', async () => {
  reset();
  window.history.replaceState(null, '', '/docs/react/start/intro');
  stubClipboard(async () => {
    throw new Error('denied');
  });
  vi.spyOn(console, 'error').mockImplementation(() => {
    // Silence the expected log.
  });
  const button = mount('const x = 1;', 'ts');

  await act(async () => button?.click());

  expect(codeCopies()).toEqual([]);
});

test.each(['Build', 'Extend', 'Debug'])(
  'quickstart %s prompt copies are distinct from code copies and contain no text',
  async (task) => {
    reset();
    window.history.replaceState(null, '', '/docs/angular/start/quick');
    stubClipboard(async () => undefined);
    const button = mount('private prompt', 'text');
    button
      ?.closest('[data-component]')
      ?.setAttribute('data-header', 'Agent prompt · ' + task);

    await act(async () => button?.click());

    expect(vi.mocked(posthog.capture).mock.calls).toEqual([
      [
        'docs:quickstart_action',
        {
          framework: 'angular',
          action: 'agent_' + task.toLowerCase() + '_copy',
          source_page: '/docs/angular/start/quick',
        },
      ],
    ]);
  },
);
