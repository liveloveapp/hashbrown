// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, onTestFinished, test, vi } from 'vitest';
import {
  hostedWorkbenchLessons,
  workbenchLessons,
} from '../examples/quickstart/runtime/workbench-lessons';
import { DOCS_DEMOS } from '../src/components/elements/docs-demo-media';
import { openPopover } from './menus/popover';
import { WorkbenchPanel } from '../src/components/workbench/WorkbenchPanel';
import { createEmbedClient } from '../src/components/workbench/embed-client';
import {
  assertWorkbenchLesson,
  WORKBENCH_LESSONS_WITHOUT_CAPTURE,
  workbenchLiveAvailability,
  workbenchMediaId,
  workbenchOrigin,
} from '../src/components/workbench/workbench-lessons';
import { workbenchMediaName } from '../src/components/workbench/workbench-media';
import styles from '../src/components/workbench/WorkbenchPanel.module.css';

// next/dynamic resolves asynchronously outside Next; render the client panel
// directly. The build check covers the split itself.
vi.mock('../src/components/workbench/WorkbenchPanelLoader', async () => ({
  WorkbenchPanelLoader: (
    await import('../src/components/workbench/WorkbenchPanelClient')
  ).WorkbenchPanelClient,
}));

const origin = 'https://workbench.hashbrown.dev';
const capture = {
  version: 1,
  lesson: 'tools',
  framework: 'react',
  commit: 'abc',
  recordedAt: '2026-10-28T00:00:00.000Z',
  events: [],
};

/**
 * Stubs the browser APIs the panel reads and returns a trigger for the
 * intersection observer. Restores the previous test's render, stubs, env
 * and timers first, so a failed test cannot leak into the next one.
 */
function setup({ narrow = false, fakeTimers = false } = {}) {
  cleanup();
  vi.restoreAllMocks();
  // jsdom has no scrollIntoView: stub it for this test only; tests spy on
  // the stub.
  Element.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });
  document
    .querySelectorAll('[data-component="code-example"]')
    .forEach((element) => element.remove());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (fakeTimers) vi.useFakeTimers();
  const observers: IntersectionObserverCallback[] = [];
  let isNarrow = narrow;
  const mediaListeners = new Set<() => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return isNarrow && query === '(max-width: 799px)';
      },
      media: query,
      addEventListener: (_: string, listener: () => void) =>
        mediaListeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        mediaListeners.delete(listener),
    })),
  );
  vi.stubGlobal(
    'IntersectionObserver',
    vi.fn(function (this: unknown, callback: IntersectionObserverCallback) {
      observers.push(callback);
      return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
    }),
  );
  const fetchMock = vi.fn(
    async (): Promise<{ ok: boolean; json: () => Promise<unknown> }> => ({
      ok: true,
      json: async () => capture,
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  const intersect = () =>
    act(() =>
      observers.forEach((callback) =>
        callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        ),
      ),
    );
  const resize = (next: boolean) =>
    act(() => {
      isNarrow = next;
      mediaListeners.forEach((listener) => listener());
    });
  return { fetchMock, intersect, resize };
}

function liveTab() {
  return document.querySelectorAll('[role="tab"]')[1] as HTMLElement;
}

function replayFrame() {
  return document.querySelector<HTMLIFrameElement>(
    'iframe[src*="embed=replay"]',
  );
}

function spyOnFrame(frame: HTMLIFrameElement) {
  return vi
    .spyOn(frame.contentWindow as Window, 'postMessage')
    .mockImplementation(() => undefined);
}

async function fromFrame(
  frame: HTMLIFrameElement,
  data: unknown,
  overrides: { origin?: string; source?: Window | null } = {},
) {
  await act(async () => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: overrides.origin ?? origin,
        source:
          'source' in overrides
            ? overrides.source
            : (frame.contentWindow as Window),
      }),
    );
    for (let tick = 0; tick < 10; tick++) await Promise.resolve();
  });
}

const ready = {
  type: 'hb-workbench:ready',
  version: 1,
  mode: 'replay',
  lesson: 'tools',
  framework: 'react',
};
const loaded = {
  type: 'hb-workbench:loaded',
  version: 1,
  milestones: [],
  commit: 'abc',
};

test('renders nothing heavy until the panel nears the viewport', () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);

  const before = document.querySelector('iframe');
  intersect();

  expect(before).toBeNull();
  expect(replayFrame()?.getAttribute('src')?.split('#')[0]).toBe(
    `${origin}/react.html?lesson=tools&embed=replay`,
  );
  expect(replayFrame()?.getAttribute('title')).toBe(
    'Hashbrown workbench replay: Tools',
  );
  expect(vi.mocked(IntersectionObserver)).toHaveBeenCalledWith(
    expect.any(Function),
    { rootMargin: '200px' },
  );
});

test('a capture that takes longer than the load window still loads', async () => {
  const { fetchMock, intersect } = setup({ fakeTimers: true });
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve) =>
        setTimeout(
          () => resolve({ ok: true, json: async () => capture }),
          9000,
        ),
      ),
  );
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, ready);

  await act(async () => {
    vi.advanceTimersByTime(9000);
    for (let tick = 0; tick < 10; tick++) await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(7999));

  expect(post).toHaveBeenCalledWith(
    { type: 'hb-workbench:load', version: 1, capture },
    origin,
  );
  expect(replayFrame()).not.toBeNull();
  expect(document.querySelector('video')).toBeNull();
});

test('a capture fetch that never settles falls back after 30 seconds', async () => {
  const { fetchMock, intersect } = setup({ fakeTimers: true });
  fetchMock.mockImplementation(() => new Promise(() => undefined));
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);
  await fromFrame(frame, ready);

  act(() => vi.advanceTimersByTime(29999));
  const before = replayFrame();
  act(() => vi.advanceTimersByTime(1));

  expect(before).not.toBeNull();
  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('loads the capture into the replay frame after ready', async () => {
  const { fetchMock, intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);

  const fetchedBeforeReady = fetchMock.mock.calls.length;
  await fromFrame(frame, ready);

  expect(fetchedBeforeReady).toBe(0);
  expect(fetchMock).toHaveBeenCalledWith(
    '/video/docs/canonical-workbench-tools-react-capture.json',
    expect.anything(),
  );
  expect(post).toHaveBeenCalledWith(
    { type: 'hb-workbench:load', version: 1, capture },
    origin,
  );
});

test('reposts load on a second ready without fetching again', async () => {
  const { fetchMock, intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);

  await fromFrame(frame, ready);
  await fromFrame(frame, ready);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(2);
});

test('falls back to the recorded video when ready never arrives', () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();

  act(() => vi.advanceTimersByTime(7999));
  const before = replayFrame();
  act(() => vi.advanceTimersByTime(1));

  expect(before).not.toBeNull();
  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('falls back when the capture never finishes loading', async () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);
  await fromFrame(frame, ready);

  act(() => vi.advanceTimersByTime(7999));
  const before = replayFrame();
  act(() => vi.advanceTimersByTime(1));

  expect(before).not.toBeNull();
  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('keeps the replay once the capture has loaded', async () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);
  act(() => vi.advanceTimersByTime(20000));

  expect(replayFrame()).not.toBeNull();
  expect(document.querySelector('video')).toBeNull();
});

test('falls back when the capture fetch fails', async () => {
  const { fetchMock, intersect } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: false,
    json: async () => ({}),
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  await fromFrame(frame, ready);

  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('falls back when the workbench rejects the capture', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  await fromFrame(frame, ready);
  await fromFrame(frame, {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'lesson',
  });

  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('keeps the replay when the workbench rejects a seek to an unknown milestone', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);
  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);

  await fromFrame(frame, {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'milestone',
  });

  expect(replayFrame()).not.toBeNull();
  expect(document.querySelector('video')).toBeNull();
});

test('ignores messages from other origins or frames', async () => {
  const { fetchMock, intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  await fromFrame(frame, ready, { origin: 'https://evil.example' });
  await fromFrame(frame, ready, { source: window });
  await fromFrame(
    frame,
    { type: 'hb-workbench:rejected', version: 1, reason: 'lesson' },
    { origin: 'https://evil.example' },
  );

  expect(fetchMock).not.toHaveBeenCalled();
  expect(replayFrame()).not.toBeNull();
});

test('the embed client dispatches only valid messages from its frame', () => {
  setup();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const handlers = {
    ready: vi.fn(),
    loaded: vi.fn(),
    rejected: vi.fn(),
    state: vi.fn(),
  };
  const client = createEmbedClient(frame, origin, handlers);
  const send = (data: unknown, from = origin) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: from,
        source: frame.contentWindow as Window,
      }),
    );

  send(ready);
  send(ready, 'https://evil.example');
  send({ ...ready, version: 2 });
  send({ type: 'other' });
  client.dispose();
  send(ready);

  expect(handlers.ready).toHaveBeenCalledTimes(1);
  expect(handlers.ready).toHaveBeenCalledWith(ready);
  frame.remove();
});

test('the embed client dispatches a refused seek to the rejected handler', () => {
  setup();
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const handlers = {
    ready: vi.fn(),
    loaded: vi.fn(),
    rejected: vi.fn(),
    state: vi.fn(),
  };
  const client = createEmbedClient(frame, origin, handlers);
  const refused = {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'milestone',
  };

  window.dispatchEvent(
    new MessageEvent('message', {
      data: refused,
      origin,
      source: frame.contentWindow as Window,
    }),
  );

  expect(handlers.rejected).toHaveBeenCalledWith(refused);
  client.dispose();
  frame.remove();
});

test('Live mounts a live frame only after the tab is clicked', () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="angular" />);
  intersect();

  const before = document.querySelector('iframe[src*="embed=live"]');
  fireEvent.click(liveTab());

  expect(before).toBeNull();
  expect(
    document
      .querySelector('iframe[src*="embed=live"]')
      ?.getAttribute('src')
      ?.split('#')[0],
  ).toBe(`${origin}/angular.html?lesson=tools&embed=live`);
  expect(replayFrame()).not.toBeNull();
  expect(
    replayFrame()?.closest('[role="tabpanel"]')?.hasAttribute('hidden'),
  ).toBe(true);
});

test('the tabs are Example and Live, with Source only when there is source', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const without = [...document.querySelectorAll('[role="tab"]')].map(
    (tab) => tab.textContent,
  );
  cleanup();

  render(
    <WorkbenchPanel
      lesson="tools"
      sdk="react"
      source={{ commit: 'abc', files: [] }}
    />,
  );
  const withSource = [...document.querySelectorAll('[role="tab"]')].map(
    (tab) => tab.textContent,
  );

  expect(without).toEqual(['Example', 'Live']);
  expect(withSource).toEqual(['Example', 'Live', 'Source']);
  expect(
    document.querySelector('[role="tab"]')?.getAttribute('aria-selected'),
  ).toBe('true');
});

const pageSource = {
  commit: 'abc',
  files: [
    { path: 'react/src/Workbench.tsx', highlights: [{ start: 2, end: 3 }] },
    { path: 'runtime/workbench.ts', highlights: [] },
  ],
};
const lineHtml = (count: number) =>
  `<pre class="shiki hashbrown"><code>${Array.from(
    { length: count },
    (_, index) =>
      `<span class="line" data-line="${index + 1}">line ${index + 1}</span>`,
  ).join('\n')}</code></pre>`;
const sourceJson = {
  commit: 'abc',
  files: [
    { path: 'react/src/Workbench.tsx', html: lineHtml(4) },
    { path: 'runtime/workbench.ts', html: lineHtml(2) },
  ],
};
const blob =
  'https://github.com/liveloveapp/hashbrown/blob/abc/www/examples/quickstart';

function sourceTab() {
  return [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (tab) => tab.textContent === 'Source',
  ) as HTMLElement;
}

async function settle() {
  await act(async () => {
    for (let tick = 0; tick < 10; tick++) await Promise.resolve();
  });
}

test('Source tab shows files, marks highlighted lines and links to GitHub at the commit', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  const fetchedBefore = fetchMock.mock.calls.length;
  fireEvent.click(sourceTab());
  await settle();
  const panel = document.getElementById(
    sourceTab().getAttribute('aria-controls') as string,
  ) as HTMLElement;
  const files = [...panel.querySelectorAll('button[aria-current]')].map(
    (button) => button.getAttribute('aria-label'),
  );
  const highlighted = [...panel.querySelectorAll('[data-highlighted]')];
  const link = () =>
    [...panel.querySelectorAll('a')].find((anchor) =>
      anchor.getAttribute('aria-label')?.includes('on GitHub'),
    );
  const firstLink = link()?.getAttribute('href');
  const region = panel.querySelector('[role="region"]');
  const regionLabel = region?.getAttribute('aria-label');
  const current = panel
    .querySelector('[aria-current="true"]')
    ?.getAttribute('aria-label');
  fireEvent.click(
    [...panel.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label') === 'runtime/workbench.ts',
    ) as HTMLElement,
  );

  expect(fetchedBefore).toBe(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/workbench-source/react/tools',
    expect.anything(),
  );
  expect(files).toEqual(['react/src/Workbench.tsx', 'runtime/workbench.ts']);
  expect(highlighted.map((line) => line.getAttribute('data-line'))).toEqual([
    '2',
    '3',
  ]);
  expect(highlighted.map((line) => line.textContent)).toEqual([
    'highlightedline 2',
    'highlightedline 3',
  ]);
  expect(
    panel.querySelector('[data-line="1"]')?.hasAttribute('data-highlighted'),
  ).toBe(false);
  expect(firstLink).toBe(`${blob}/react/src/Workbench.tsx#L2-L3`);
  expect(region?.getAttribute('tabindex')).toBe('0');
  expect(regionLabel).toBe('react/src/Workbench.tsx source');
  expect(current).toBe('react/src/Workbench.tsx');
  expect(link()?.textContent).toBe('');
  expect(link()?.querySelector('svg')).not.toBeNull();
  expect(link()?.getAttribute('aria-label')).toBe(
    'View runtime/workbench.ts on GitHub',
  );
  expect(link()?.getAttribute('href')).toBe(`${blob}/runtime/workbench.ts`);
  expect(panel.querySelectorAll('[data-highlighted]')).toHaveLength(0);
});

test('Source fetches once, however often the tab is opened', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  fireEvent.click(sourceTab());
  await settle();
  fireEvent.click(document.querySelector('[role="tab"]') as HTMLElement);
  fireEvent.click(sourceTab());
  await settle();

  expect(
    (fetchMock.mock.calls as unknown[][]).filter(([url]) =>
      String(url).startsWith('/workbench-source/'),
    ),
  ).toHaveLength(1);
});

test('Source groups filenames in collapsible real directories', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  fireEvent.click(sourceTab());
  await settle();
  const explorer = document.querySelector(
    'nav[aria-label="Lesson files"]',
  ) as HTMLElement;
  const folders = [...explorer.querySelectorAll('summary')].map(
    (folder) => folder.textContent,
  );
  const folder = explorer.querySelector('details') as HTMLDetailsElement;
  folder.open = false;
  fireEvent.click(
    explorer.querySelector(
      'button[aria-label="runtime/workbench.ts"]',
    ) as HTMLElement,
  );

  expect(folders).toEqual(['react', 'src', 'runtime']);
  expect(folder.open).toBe(false);
  expect(
    explorer.querySelector('button[aria-label="react/src/Workbench.tsx"]')
      ?.textContent,
  ).toContain('Workbench.tsx');
  expect(
    document
      .querySelector('[role="region"][aria-label$=" source"]')
      ?.getAttribute('aria-label'),
  ).toBe('runtime/workbench.ts source');
});

test('source navigation keeps full path names without lesson highlight decorations', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  const file = document.querySelector(
    'button[aria-label="react/src/Workbench.tsx"]',
  ) as HTMLElement;
  const navigation = document.querySelector(
    'nav[aria-label="Lesson files"]',
  ) as HTMLElement;

  expect(file.getAttribute('aria-describedby')).toBeNull();
  expect(navigation.textContent).not.toMatch(/highlighted in this lesson/i);
  expect(navigation.textContent).not.toContain('●');
});

test('mobile Source opens a collapsed file picker and closes it after selection', async () => {
  const { fetchMock } = setup({ narrow: true });
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  expect(
    [...document.querySelectorAll('[role="tab"]')].map(
      (tab) => tab.textContent,
    ),
  ).toEqual(['Example', 'Live', 'Source']);
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(sourceTab());
  await settle();
  const toggle = document.querySelector(
    'button[aria-controls][aria-expanded]',
  ) as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(
    document.querySelector(
      'button[aria-label="runtime/workbench.ts"]',
    ) as HTMLElement,
  );

  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(toggle.textContent).toContain('workbench.ts');
  expect(document.activeElement).toBe(toggle);
  expect(
    document
      .querySelector('[role="region"][aria-label$=" source"]')
      ?.getAttribute('aria-label'),
  ).toBe('runtime/workbench.ts source');
  expect(document.querySelector('iframe')).toBeNull();
});

test('Source selection and loaded files survive desktop to mobile resizing', async () => {
  const { fetchMock, resize } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  fireEvent.click(sourceTab());
  await settle();
  fireEvent.click(
    document.querySelector(
      'button[aria-label="runtime/workbench.ts"]',
    ) as HTMLElement,
  );

  resize(true);
  const mobileRegion = document.querySelector(
    '[role="region"][aria-label$=" source"]',
  );
  resize(false);

  expect(mobileRegion?.getAttribute('aria-label')).toBe(
    'runtime/workbench.ts source',
  );
  expect(document.querySelector('[role="region"][aria-label$=" source"]')).toBe(
    mobileRegion,
  );
  expect(
    document.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
  ).toBe('Source');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('unmounting while Source loads aborts the fetch', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(() => new Promise(() => undefined));
  const { unmount } = render(
    <WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />,
  );
  fireEvent.click(sourceTab());
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  const before = init.signal?.aborted;

  unmount();

  expect(before).toBe(false);
  expect(init.signal?.aborted).toBe(true);
});

test('Source shows a note and GitHub links when the source cannot load', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: false,
    json: async () => ({}),
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);

  fireEvent.click(sourceTab());
  await settle();
  const panel = document.getElementById(
    sourceTab().getAttribute('aria-controls') as string,
  ) as HTMLElement;

  expect(panel.textContent).toContain("Couldn't load the source");
  expect(
    [...panel.querySelectorAll('a')].map((anchor) =>
      anchor.getAttribute('href'),
    ),
  ).toEqual([
    `${blob}/react/src/Workbench.tsx#L2-L3`,
    `${blob}/runtime/workbench.ts`,
  ]);
});

test('arrow keys move between tabs', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const [replay, live] = document.querySelectorAll<HTMLElement>('[role="tab"]');

  fireEvent.keyDown(replay, { key: 'ArrowRight' });

  expect(live.getAttribute('aria-selected')).toBe('true');
  expect(document.activeElement).toBe(live);
});

test('loopback lessons link to running locally instead of Live', () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="server-threads" sdk="react" />);
  intersect();

  fireEvent.click(liveTab());

  expect(document.querySelector('iframe[src*="embed=live"]')).toBeNull();
  expect(document.body.textContent).toContain(
    'This lesson runs only on a local server',
  );
  expect(
    document.querySelector(
      'a[href="/docs/react/start/workbench#run-the-example"]',
    ),
  ).not.toBeNull();
});

test('production-recovery links to the b4run reference instead of Live', () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="production-recovery" sdk="angular" />);
  intersect();

  fireEvent.click(liveTab());

  expect(document.querySelector('iframe[src*="embed=live"]')).toBeNull();
  expect(document.body.textContent).toContain('TypeScript/Postgres');
  expect(document.body.textContent).not.toContain('local server');
  expect(
    document.querySelector(
      'a[href="/docs/angular/platform/b4run#run-the-reference"]',
    ),
  ).not.toBeNull();
});

test.each([false, true])(
  'production-recovery renders no hosted workbench link (narrow: %s)',
  (narrow) => {
    const { intersect } = setup({ narrow });
    render(<WorkbenchPanel lesson="production-recovery" sdk="react" />);
    intersect();

    if (!narrow) fireEvent.click(liveTab());

    expect(document.querySelector('iframe[src*="embed=live"]')).toBeNull();
    expect(document.querySelector(`a[href^="${origin}"]`)).toBeNull();
    expect(document.body.textContent).not.toContain('Open full workbench');
  },
);

test.each([false, true])(
  'loopback lessons render no hosted open link (narrow: %s)',
  (narrow) => {
    const { intersect } = setup({ narrow });
    render(<WorkbenchPanel lesson="public-endpoint" sdk="angular" />);
    intersect();

    expect(document.querySelector(`a[href^="${origin}"]`)).toBeNull();
    expect(document.body.textContent).not.toContain('Open full workbench');
  },
);

test('every lesson is either live on the hosted workbench or links to a local run', () => {
  const hosted = new Set(hostedWorkbenchLessons.map((lesson) => lesson.id));

  const availability = workbenchLessons.map((lesson) => ({
    lesson,
    react: workbenchLiveAvailability(lesson.id, 'react'),
  }));

  for (const { lesson, react } of availability) {
    const live = hosted.has(lesson.id) && lesson.host !== 'loopback';
    expect(react.live, lesson.id).toBe(live);
    if (react.live) continue;
    expect(react.href, lesson.id).toBe(
      lesson.host === 'production-reference'
        ? '/docs/react/platform/b4run#run-the-reference'
        : '/docs/react/start/workbench#run-the-example',
    );
  }
  expect(workbenchLiveAvailability('production-recovery', 'react')).toEqual({
    live: false,
    reason: 'production-reference',
    href: '/docs/react/platform/b4run#run-the-reference',
  });
  expect(workbenchLiveAvailability('tools', 'react')).toEqual({ live: true });
  expect(
    workbenchLessons
      .filter((lesson) => lesson.host === 'loopback')
      .map((lesson) => lesson.id),
  ).toEqual(['server-threads', 'public-endpoint']);
});

test('narrow viewports get a lazy guided player and an open link', () => {
  const { intersect } = setup({ narrow: true });
  render(<WorkbenchPanel lesson="structured-output" sdk="react" />);

  expect(document.querySelector('iframe')).toBeNull();
  intersect();

  expect(document.querySelector('video')).toBeNull();
  expect(replayFrame()?.src).toContain('lesson=structured-output&embed=replay');
  expect(
    document.querySelector(
      `a[href^="${origin}/react.html?lesson=structured-output"]`,
    )?.textContent,
  ).toContain('Open full workbench');
});

test('production-recovery replays its capture lazily', async () => {
  const { fetchMock, intersect } = setup();
  render(<WorkbenchPanel lesson="production-recovery" sdk="angular" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  const fetchedBeforeReady = fetchMock.mock.calls.length;
  await fromFrame(frame, {
    ...ready,
    lesson: 'production-recovery',
    framework: 'angular',
  });

  expect(WORKBENCH_LESSONS_WITHOUT_CAPTURE).toEqual([]);
  expect(fetchedBeforeReady).toBe(0);
  expect(fetchMock).toHaveBeenCalledWith(
    '/video/docs/canonical-workbench-production-recovery-angular-capture.json',
    expect.anything(),
  );
});

test('a panel without a capture replays the video and never fetches', async () => {
  const { fetchMock, intersect } = setup();
  const { WorkbenchPanelClient } =
    await import('../src/components/workbench/WorkbenchPanelClient');
  render(
    <WorkbenchPanelClient
      lesson="tools"
      sdk="react"
      origin={origin}
      mediaId="canonical-workbench-tools-react"
      title="Tools"
      width={1440}
      height={810}
      hasCapture={false}
      availability={{ live: true }}
      openHref={null}
      fallback={<video poster="/poster.png" />}
    />,
  );
  intersect();

  expect(replayFrame()).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(document.querySelector('video')?.getAttribute('poster')).toBe(
    '/poster.png',
  );
});

for (const sdk of ['react', 'angular'] as const) {
  test.each([
    'save-text-conversations',
    'production-recovery',
    'server-threads',
  ] as const)(
    sdk + ' %s has no instructions pointing at an absent video',
    (lesson) => {
      const { intersect } = setup();

      render(<WorkbenchPanel lesson={lesson} sdk={sdk} />);
      intersect();

      expect(replayFrame()).not.toBeNull();
      expect(document.body.textContent).not.toContain('the video shows');
    },
  );

  test.each([
    'public-endpoint',
    'production-recovery',
    'server-threads',
  ] as const)(
    sdk +
      ' %s keeps the same player height and provides an accessible setup link',
    (lesson) => {
      const { intersect } = setup({ narrow: true });
      render(<WorkbenchPanel lesson={lesson} sdk={sdk} />);
      intersect();
      const height = replayFrame()?.style.height;

      fireEvent.click(liveTab());
      const notice = document.querySelector<HTMLElement>(
        '[role="tabpanel"]:not([hidden]) [role="status"]',
      );

      expect(height).toBe('520px');
      expect(notice?.style.height).toBe(height);
      expect(notice?.querySelector('a')?.getAttribute('href')).toMatch(
        new RegExp('^/docs/' + sdk + '/.*#run-the-'),
      );
      expect(document.querySelector('iframe[src*="embed=live"]')).toBeNull();
    },
  );
}

test('workbenchMediaId maps generative-ui and structured-output to their media names', () => {
  const lessons = workbenchLessons.map((lesson) => lesson.id);

  const ids = lessons.flatMap((lesson) => [
    workbenchMediaId(lesson, 'react'),
    workbenchMediaId(lesson, 'angular'),
  ]);

  expect(workbenchMediaId('generative-ui', 'react')).toBe(
    'canonical-workbench-ui-react',
  );
  expect(workbenchMediaId('structured-output', 'angular')).toBe(
    'canonical-workbench-structured-angular',
  );
  expect(workbenchMediaName('tools')).toBe('tools');
  expect(ids.filter((id) => !Object.hasOwn(DOCS_DEMOS, id))).toEqual([]);
});

test.each([
  [undefined, origin],
  ['http://localhost:4300', 'http://localhost:4300'],
])(
  'workbenchOrigin reads NEXT_PUBLIC_WORKBENCH_ORIGIN %s as %s',
  (configured, expected) => {
    setup();
    vi.stubEnv('NEXT_PUBLIC_WORKBENCH_ORIGIN', configured);

    const value = workbenchOrigin();

    expect(value).toBe(expected);
  },
);

test('workbenchOrigin drops a trailing slash or path from the configured value', () => {
  setup();
  vi.stubEnv('NEXT_PUBLIC_WORKBENCH_ORIGIN', 'http://localhost:4300/');

  const configured = workbenchOrigin();

  expect(configured).toBe('http://localhost:4300');
});

test.each(['', 'not a url'])(
  'workbenchOrigin falls back to the hosted workbench for %j',
  (configured) => {
    setup();
    vi.stubEnv('NEXT_PUBLIC_WORKBENCH_ORIGIN', configured);

    const value = workbenchOrigin();

    expect(value).toBe(origin);
  },
);

test('assertWorkbenchLesson accepts lesson ids and throws on anything else', () => {
  const known = 'tools';
  const unknown = 'ui';

  const lesson = assertWorkbenchLesson(known);

  expect(lesson).toBe('tools');
  expect(() => assertWorkbenchLesson(unknown)).toThrow(
    'Unknown workbench lesson: ui',
  );
});

test('the replay poster loads lazily', () => {
  setup();

  render(<WorkbenchPanel lesson="tools" sdk="react" />);

  expect(document.querySelector('img')?.getAttribute('loading')).toBe('lazy');
});

function liveFrame() {
  return document.querySelector<HTMLIFrameElement>('iframe[src*="embed=live"]');
}

const liveReady = {
  type: 'hb-workbench:ready',
  version: 1,
  mode: 'live',
  lesson: 'tools',
  framework: 'angular',
};

test('Live stays once the live workbench says ready', async () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="angular" />);
  intersect();
  fireEvent.click(liveTab());

  await fromFrame(liveFrame() as HTMLIFrameElement, liveReady);
  act(() => vi.advanceTimersByTime(20000));

  expect(liveFrame()).not.toBeNull();
  expect(document.body.textContent).not.toContain(
    "Couldn't load the live workbench.",
  );
});

test('Live falls back when no ready arrives in 8 seconds', () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="angular" />);
  intersect();
  fireEvent.click(liveTab());

  act(() => vi.advanceTimersByTime(7999));
  const before = liveFrame();
  act(() => vi.advanceTimersByTime(1));

  expect(before).not.toBeNull();
  expect(liveFrame()).toBeNull();
  const panel = liveTab().getAttribute('aria-controls') as string;
  const live = document.getElementById(panel) as HTMLElement;
  expect(live.textContent).toContain("Couldn't load the live workbench.");
  expect(
    live.querySelector(`a[href="${origin}/angular.html?lesson=tools"]`),
  ).not.toBeNull();
});

test('Try again after a Live failure mounts a fresh live frame', () => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="angular" />);
  intersect();
  fireEvent.click(liveTab());
  const first = liveFrame();
  act(() => vi.advanceTimersByTime(8000));
  const retry = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === 'Try again',
  ) as HTMLElement;

  fireEvent.click(retry);

  const second = liveFrame();
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(second).not.toBe(first);
  expect(document.body.textContent).not.toContain(
    "Couldn't load the live workbench.",
  );
  expect(document.activeElement).toBe(liveTab());
  act(() => vi.advanceTimersByTime(8000));
  expect(liveFrame()).toBeNull();
  expect(document.body.textContent).toContain(
    "Couldn't load the live workbench.",
  );
});

test.each([
  ['another lesson', { lesson: 'streaming' }],
  ['another framework', { framework: 'react' }],
  ['replay mode', { mode: 'replay' }],
])('Live falls back on a ready for %s', async (_, override) => {
  const { intersect } = setup({ fakeTimers: true });
  render(<WorkbenchPanel lesson="tools" sdk="angular" />);
  intersect();
  fireEvent.click(liveTab());

  await fromFrame(liveFrame() as HTMLIFrameElement, {
    ...liveReady,
    ...override,
  });

  expect(liveFrame()).toBeNull();
  expect(document.body.textContent).toContain(
    "Couldn't load the live workbench.",
  );
});

test.each([
  ['another lesson', { lesson: 'streaming' }],
  ['another framework', { framework: 'angular' }],
  ['live mode', { mode: 'live' }],
])('Replay falls back on a ready for %s', async (_, override) => {
  const { fetchMock, intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);

  await fromFrame(frame, { ...ready, ...override });

  expect(fetchMock).not.toHaveBeenCalled();
  expect(replayFrame()).toBeNull();
  expect(document.querySelector('video')).not.toBeNull();
});

test('the Live frame may use the built-in model and the clipboard', () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();

  fireEvent.click(liveTab());

  expect(liveFrame()?.getAttribute('allow')).toBe(
    'language-model; clipboard-write',
  );
});

test('arrowing onto Live does not start the live workbench', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const [replay, live] = document.querySelectorAll<HTMLElement>('[role="tab"]');

  fireEvent.keyDown(replay, { key: 'ArrowRight' });

  expect(live.getAttribute('aria-selected')).toBe('true');
  expect(liveFrame()).toBeNull();
});

test('pressing Enter on the Live tab starts the live workbench', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const [replay, live] = document.querySelectorAll<HTMLElement>('[role="tab"]');
  fireEvent.keyDown(replay, { key: 'ArrowRight' });

  fireEvent.keyDown(live, { key: 'Enter' });

  expect(liveFrame()).not.toBeNull();
});

test('Space on a tab is left to the native button click, so it activates once', () => {
  setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const [replay, live] = document.querySelectorAll<HTMLElement>('[role="tab"]');
  fireEvent.keyDown(replay, { key: 'ArrowRight' });

  // A button fires its own click for Space; the keydown must not also act.
  const notPrevented = fireEvent.keyDown(live, { key: ' ' });
  const afterKeyDown = liveFrame();
  fireEvent.keyUp(live, { key: ' ' });
  fireEvent.click(live);

  expect(notPrevented).toBe(true);
  expect(afterKeyDown).toBeNull();
  expect(document.querySelectorAll('iframe[src*="embed=live"]')).toHaveLength(
    1,
  );
});

function addSnippet(header = 'react/src/Workbench.tsx') {
  const snippet = document.createElement('div');
  snippet.id = 'code-example-0';
  snippet.dataset['component'] = 'code-example';
  snippet.dataset['header'] = header;
  document.body.append(snippet);
  return snippet;
}

function seeItRun(
  moment = 'tool-call',
  snippet = 'code-example-0',
  lines?: { start: number; end: number },
) {
  act(() => {
    document.dispatchEvent(
      new CustomEvent('hb-workbench:see-it-run', {
        bubbles: true,
        detail: { moment, snippet, ...(lines ? { lines } : {}) },
      }),
    );
  });
}

test('See it run scrolls to the panel, seeks the replay and highlights the snippet', async () => {
  const { intersect } = setup();
  const scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(
    scrollIntoView,
  );
  const snippet = addSnippet();
  const stale = addSnippet();
  stale.id = 'code-example-1';
  stale.setAttribute('data-highlighted', '');
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);

  seeItRun();

  expect(scrollIntoView).toHaveBeenCalledWith({
    block: 'center',
    behavior: 'smooth',
  });
  expect(post).toHaveBeenLastCalledWith(
    { type: 'hb-workbench:seek', version: 1, milestone: 'tool-call' },
    origin,
  );
  expect(snippet.hasAttribute('data-highlighted')).toBe(true);
  expect(stale.hasAttribute('data-highlighted')).toBe(false);
});

test('See it run before the replay loads seeks once loaded', async () => {
  const { intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  const post = vi.fn();

  seeItRun();
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  vi.spyOn(frame.contentWindow as Window, 'postMessage').mockImplementation(
    post,
  );
  await fromFrame(frame, ready);
  const beforeLoaded = post.mock.calls.filter(
    ([message]) => message.type === 'hb-workbench:seek',
  );
  await fromFrame(frame, loaded);

  const seeks = post.mock.calls.filter(
    ([message]) => message.type === 'hb-workbench:seek',
  );
  expect(beforeLoaded).toEqual([]);
  expect(seeks).toEqual([
    [{ type: 'hb-workbench:seek', version: 1, milestone: 'tool-call' }, origin],
  ]);
});

test('See it run selects the snippet file in Source without opening it', async () => {
  const { intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet('runtime/workbench.ts');
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();

  seeItRun();
  const current = document
    .querySelector('[aria-current="true"]')
    ?.getAttribute('aria-label');

  expect(current).toBe('runtime/workbench.ts');
  expect(
    document.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
  ).toBe('Example');
});

test('See it run on a failed replay still scrolls and highlights', async () => {
  const { intersect } = setup();
  const scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(
    scrollIntoView,
  );
  const snippet = addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'lesson',
  });

  seeItRun();

  expect(scrollIntoView).toHaveBeenCalled();
  expect(snippet.hasAttribute('data-highlighted')).toBe(true);
  expect(post).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: 'hb-workbench:seek' }),
    origin,
  );
});

test('See it run on a narrow screen scrolls and highlights', () => {
  setup({ narrow: true });
  const scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(
    scrollIntoView,
  );
  const snippet = addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);

  seeItRun();

  expect(scrollIntoView).toHaveBeenCalled();
  expect(snippet.hasAttribute('data-highlighted')).toBe(true);
});

test('See it run moves focus to the Replay tab without scrolling again', () => {
  const { intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();

  seeItRun();

  const replay = document.querySelector('[role="tab"][aria-selected="true"]');
  expect(document.activeElement).toBe(replay);
  expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  focus.mockRestore();
});

test('See it run on a narrow screen moves focus to the Replay tab', () => {
  setup({ narrow: true });
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet();
  render(<WorkbenchPanel lesson="streaming" sdk="react" />);

  seeItRun();

  expect(document.activeElement?.getAttribute('role')).toBe('tab');
  expect(document.activeElement?.textContent).toBe('Example');
});

function seeks(post: ReturnType<typeof spyOnFrame>) {
  return post.mock.calls.filter(
    ([message]) => (message as { type: string }).type === 'hb-workbench:seek',
  );
}

function loads(post: ReturnType<typeof spyOnFrame>) {
  return post.mock.calls.filter(
    ([message]) => (message as { type: string }).type === 'hb-workbench:load',
  );
}

test('two readys before the capture arrives post one load, and a pending See it run still seeks', async () => {
  const { fetchMock, intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet();
  let resolveFetch: (value: {
    ok: boolean;
    json: () => Promise<unknown>;
  }) => void = () => undefined;
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
  );
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, ready);
  seeItRun();
  await fromFrame(frame, ready);

  await act(async () => {
    resolveFetch({ ok: true, json: async () => capture });
    for (let tick = 0; tick < 10; tick++) await Promise.resolve();
  });
  await fromFrame(frame, loaded);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(loads(post)).toEqual([
    [{ type: 'hb-workbench:load', version: 1, capture }, origin],
  ]);
  expect(seeks(post)).toEqual([
    [{ type: 'hb-workbench:seek', version: 1, milestone: 'tool-call' }, origin],
  ]);
});

test('a reload after a seek seeks back to the last moment', async () => {
  const { intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);
  seeItRun('tool-readcontext-1');

  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);

  expect(loads(post)).toHaveLength(2);
  expect(seeks(post)).toEqual([
    [
      {
        type: 'hb-workbench:seek',
        version: 1,
        milestone: 'tool-readcontext-1',
      },
      origin,
    ],
    [
      {
        type: 'hb-workbench:seek',
        version: 1,
        milestone: 'tool-readcontext-1',
      },
      origin,
    ],
  ]);
});

test('an unknown moment after See it run keeps the replay and the open link', async () => {
  const { intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);
  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);
  seeItRun('no-such-moment');

  await fromFrame(frame, {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'milestone',
  });

  expect(replayFrame()).not.toBeNull();
  expect(document.querySelector('video')).toBeNull();
  expect(
    document.querySelector(`a[href^="${origin}/react.html?lesson=tools"]`)
      ?.textContent,
  ).toContain('Open full workbench');
});

test('the narrow panel is a region named for the lesson', () => {
  setup({ narrow: true });
  render(<WorkbenchPanel lesson="streaming" sdk="react" />);

  const panel = document.querySelector('[data-component="workbench-panel"]');

  expect(panel?.getAttribute('role')).toBe('region');
  expect(panel?.getAttribute('aria-label')).toBe('Streaming workbench');
});

test('Source holds the replay frame box while it loads', async () => {
  const { fetchMock } = setup();
  fetchMock.mockImplementation(() => new Promise(() => undefined));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  const sourceTab = document.querySelectorAll<HTMLElement>('[role="tab"]')[2];

  fireEvent.click(sourceTab);

  const panel = document.getElementById(
    sourceTab.getAttribute('aria-controls') as string,
  );
  expect(panel?.textContent).toContain('Loading source');
  expect(panel?.style.aspectRatio).toBe('4 / 3');
});

test('See it run scrolls Source to the clicked snippet, not the first highlight', async () => {
  const { fetchMock, intersect } = setup();
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(vi.fn());
  // jsdom has no layout: place each line 20px below the last.
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(
    function (this: HTMLElement) {
      return Number(this.dataset['line'] ?? 0) * 20;
    },
  );
  const ranges = [
    { start: 2, end: 3 },
    { start: 6, end: 7 },
    { start: 10, end: 11 },
  ];
  ranges.forEach((range, index) => {
    const snippet = addSnippet();
    snippet.id = `code-example-${index}`;
    snippet.dataset['lines'] = `${range.start}-${range.end}`;
  });
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({
      commit: 'abc',
      files: [{ path: 'react/src/Workbench.tsx', html: lineHtml(12) }],
    }),
  }));
  render(
    <WorkbenchPanel
      lesson="tools"
      sdk="react"
      source={{
        commit: 'abc',
        files: [{ path: 'react/src/Workbench.tsx', highlights: ranges }],
      }}
    />,
  );
  intersect();

  seeItRun('tool-call', 'code-example-2', ranges[2]);
  fireEvent.click(sourceTab());
  await settle();

  const code = document.querySelector<HTMLElement>(
    '[role="region"][aria-label$=" source"]',
  );
  expect(code?.scrollTop).toBe(10 * 20 - 16);
});

test('choosing a file in the explorer clears a previous snippet scroll target', async () => {
  const { fetchMock } = setup();
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(
    function (this: HTMLElement) {
      return Number(this.dataset['line'] ?? 0) * 20;
    },
  );
  addSnippet();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => sourceJson,
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  seeItRun('tool-call', 'code-example-0', { start: 4, end: 4 });
  fireEvent.click(sourceTab());
  await settle();
  const code = document.querySelector<HTMLElement>(
    '[role="region"][aria-label$=" source"]',
  );
  const snippetScroll = code?.scrollTop;

  fireEvent.click(
    document.querySelector(
      'button[aria-label="react/src/Workbench.tsx"]',
    ) as HTMLElement,
  );

  expect(snippetScroll).toBe(4 * 20 - 16);
  expect(code?.scrollTop).toBe(2 * 20 - 16);
});

test('the server render has the narrow video and the tabbed panel, each shown by its media query', () => {
  setup();
  const host = document.createElement('div');

  host.innerHTML = renderToString(
    <WorkbenchPanel lesson="tools" sdk="react" />,
  );

  const [narrow, tabbed] = host.querySelectorAll<HTMLElement>(
    '[data-component="workbench-panel"]',
  );
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../src/components/workbench/WorkbenchPanel.module.css',
    ),
    'utf8',
  ).replace(/\s+/g, ' ');
  expect(narrow.classList.contains(styles.narrow)).toBe(true);
  expect(narrow.querySelector('video')).not.toBeNull();
  // Browsers fetch a video poster even when hidden, so desktop must not see one.
  expect(narrow.querySelector('video')?.hasAttribute('poster')).toBe(false);
  expect(narrow.querySelector('video')?.dataset['poster']).toBe(
    '/video/docs/canonical-workbench-tools-react-poster.png',
  );
  expect(narrow.querySelector('[role="tablist"]')).toBeNull();
  expect(tabbed.classList.contains(styles.wide)).toBe(true);
  expect(tabbed.querySelector('[role="tablist"]')).not.toBeNull();
  expect(tabbed.querySelector('video')).toBeNull();
  expect(tabbed.querySelector('img')?.getAttribute('loading')).toBe('lazy');
  expect(css).toContain(
    '@media (max-width: 799px) { .wide { display: none; } }',
  );
  expect(css).toContain(
    '@media (min-width: 800px) { .narrow { display: none; } }',
  );
});

test('a phone hydrates into one lazy guided replay without loading its frame early', async () => {
  setup({ narrow: true });
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <WorkbenchPanel lesson="streaming" sdk="react" />,
  );
  document.body.append(host);
  onTestFinished(() => host.remove());
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  await act(async () => {
    const root = hydrateRoot(
      host,
      <WorkbenchPanel lesson="streaming" sdk="react" />,
    );
    onTestFinished(() => root.unmount());
  });

  const panels = host.querySelectorAll('[data-component="workbench-panel"]');
  expect(errors).not.toHaveBeenCalled();
  expect(panels).toHaveLength(1);
  expect(panels[0].querySelector('video')).toBeNull();
  expect(host.querySelector('iframe')).toBeNull();
  expect(host.querySelector('[role="tablist"]')).not.toBeNull();
  expect(vi.mocked(IntersectionObserver)).toHaveBeenCalled();
});

test('a phone hydrates Source without hiding it or starting replay work', async () => {
  setup({ narrow: true });
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <WorkbenchPanel lesson="streaming" sdk="react" source={pageSource} />,
  );
  document.body.append(host);
  onTestFinished(() => host.remove());
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  await act(async () => {
    const root = hydrateRoot(
      host,
      <WorkbenchPanel lesson="streaming" sdk="react" source={pageSource} />,
    );
    onTestFinished(() => root.unmount());
  });

  const panels = host.querySelectorAll('[data-component="workbench-panel"]');
  expect(errors).not.toHaveBeenCalled();
  expect(panels).toHaveLength(1);
  expect(panels[0].classList.contains(styles.wide)).toBe(false);
  expect(
    [...host.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent),
  ).toEqual(['Example', 'Live', 'Source']);
  expect(host.querySelector('video')).toBeNull();
  expect(host.querySelector('iframe')).toBeNull();
  expect(vi.mocked(IntersectionObserver)).toHaveBeenCalled();
});

test('Tools and Prose keep the guided replay interactive on narrow screens', () => {
  const { intersect } = setup({ narrow: true });
  render(
    <>
      <WorkbenchPanel lesson="tools" sdk="react" />
      <WorkbenchPanel lesson="prose" sdk="angular" />
    </>,
  );

  intersect();

  expect(
    [...document.querySelectorAll('iframe')].map(
      (frame) => frame.src.split('#')[0],
    ),
  ).toEqual([
    origin + '/react.html?lesson=tools&embed=replay',
    origin + '/angular.html?lesson=prose&embed=replay',
  ]);
  expect(document.querySelector('video')).toBeNull();
});

test('a replay resizes only for a valid height sent by its own frame', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const size = { type: 'hb-workbench:size', version: 1, height: 628 };

  await fromFrame(frame, size, { origin: 'https://example.org' });
  const before = frame.style.height;
  await fromFrame(frame, size);
  await fromFrame(frame, { ...size, height: -10 });

  expect(before).toBe('520px');
  expect(frame.style.height).toBe('628px');
});

test('blog panels switch the capture, frame and source together', () => {
  const { intersect } = setup();
  const { getByRole } = render(
    <WorkbenchPanel lesson="tools" sdk="react" alternateSource={pageSource} />,
  );
  intersect();

  const trigger = getByRole('button', { name: 'React framework for Tools' });
  expect(trigger.querySelector('svg')).toBeTruthy();
  openPopover(trigger);
  fireEvent.click(getByRole('menuitemradio', { name: 'Angular' }));
  intersect();

  expect(replayFrame()?.getAttribute('src')?.split('#')[0]).toBe(
    origin + '/angular.html?lesson=tools&embed=replay',
  );
  expect(document.activeElement).toBe(
    getByRole('button', { name: 'Angular framework for Tools' }),
  );
  expect(getByRole('tab', { name: 'Source' })).toBeTruthy();
});

test('guided Source keeps the selected live frame in the workspace', async () => {
  const { intersect, fetchMock } = setup();
  fetchMock.mockResolvedValue({ ok: true, json: async () => sourceJson });
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  fireEvent.click(liveTab());
  const live = document.querySelector<HTMLIFrameElement>(
    'iframe[src*="embed=live"]',
  ) as HTMLIFrameElement;

  await fromFrame(live, { type: 'hb-workbench:size', version: 1, height: 652 });
  fireEvent.click(sourceTab());
  await settle();

  expect(live.style.height).toBe('652px');
  expect(live.closest('[hidden]')).toBeNull();
  expect(replayFrame()?.closest('[hidden]')).toBeTruthy();
});

test('embedded Source follows only known step messages from its own frame', async () => {
  const { intersect, fetchMock } = setup();
  fetchMock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({
      files: [
        {
          ...sourceJson.files[0],
          ranges: { call: { start: 1, end: 1 }, handler: { start: 3, end: 4 } },
        },
      ],
    }),
  }));
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const message = { type: 'hb-workbench:focus', version: 1, focus: 'call' };
  fireEvent.click(sourceTab());
  await settle();

  await fromFrame(frame, message);
  const first = document
    .querySelector('.wb-source-hit')
    ?.getAttribute('data-line');
  await fromFrame(frame, { ...message, focus: 'handler' });
  await fromFrame(frame, message, { origin: 'https://untrusted.example' });
  await fromFrame(frame, { ...message, focus: 'constructor' });

  expect(first).toBe('1');
  expect(
    [...document.querySelectorAll('.wb-source-hit')].map((el) =>
      el.getAttribute('data-line'),
    ),
  ).toEqual(['3', '4']);
});

test('inline source shares a stable panel with the run and follows the frame back to steps', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, { ...ready, inlineSource: true });
  await fromFrame(frame, loaded);
  const id = frame.closest('[role=tabpanel]')?.id;

  fireEvent.click(sourceTab());
  const controlled = sourceTab().getAttribute('aria-controls');
  await fromFrame(frame, { type: 'hb-workbench:source-closed', version: 1 });

  expect(controlled).toBe(id);
  expect(post).toHaveBeenCalledWith(
    { type: 'hb-workbench:source', version: 1, open: true },
    origin,
  );
  expect(sourceTab().getAttribute('aria-selected')).toBe('false');
  expect(replayFrame()).toBe(frame);
});

test('blog autoplay waits for the recording and bottom edge, runs once and pauses offscreen', async () => {
  const { intersect } = setup();
  render(
    <WorkbenchPanel lesson="tools" sdk="react" source={pageSource} autoplay />,
  );
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, ready);
  const autoplay = (active: boolean) => ({
    type: 'hb-workbench:autoplay',
    version: 1,
    active,
  });
  expect(post).not.toHaveBeenCalledWith(autoplay(true), origin);
  await fromFrame(frame, loaded);
  const autoplayObserver = vi
    .mocked(IntersectionObserver)
    .mock.calls.find(([, config]) => Array.isArray(config?.threshold));
  if (!autoplayObserver) throw new Error('No playback observer');
  const [notify, options] = autoplayObserver;
  const edge = document.querySelector('[data-replay-edge]') as HTMLElement;
  const visibility = (target: Element, ratio: number) =>
    act(() =>
      notify(
        [
          {
            target,
            isIntersecting: ratio > 0,
            intersectionRatio: ratio,
          } as IntersectionObserverEntry,
        ],
        {} as IntersectionObserver,
      ),
    );

  visibility(frame, 0.9);
  visibility(edge, 0.5);
  expect(post).not.toHaveBeenCalledWith(autoplay(true), origin);
  visibility(edge, 1);
  visibility(frame, 0);
  visibility(edge, 1);

  expect(options?.threshold).toContain(1);
  expect(edge).toBeTruthy();
  expect(
    post.mock.calls.filter(([m]) => m.type === 'hb-workbench:autoplay'),
  ).toEqual([
    [autoplay(true), origin],
    [autoplay(false), origin],
  ]);
});

test('docs leave replay manual even when the entire frame is visible', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);

  await fromFrame(frame, ready);
  await fromFrame(frame, loaded);
  intersect();

  expect(document.querySelector('[data-replay-edge]')).toBeNull();
  expect(
    post.mock.calls.some(([m]) => m.type === 'hb-workbench:autoplay'),
  ).toBe(false);
});

test('See it run passes the clicked snippet to inline Source only once', async () => {
  const { intersect } = setup();
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  await fromFrame(frame, { ...ready, inlineSource: true });
  await fromFrame(frame, loaded);

  seeItRun('tool-call', 'code-example-0', { start: 3, end: 4 });
  fireEvent.click(sourceTab());
  await fromFrame(frame, { type: 'hb-workbench:source-closed', version: 1 });
  fireEvent.click(sourceTab());

  const openings = post.mock.calls
    .map(([message]) => message)
    .filter((m) => m.type === 'hb-workbench:source' && m.open);
  expect(openings).toEqual([
    {
      type: 'hb-workbench:source',
      version: 1,
      open: true,
      snippet: { path: 'react/src/Workbench.tsx', start: 3, end: 4 },
    },
    { type: 'hb-workbench:source', version: 1, open: true },
  ]);
});

test('an open inline Source falls back to highlighted files if the replay rejects its capture', async () => {
  const { intersect, fetchMock } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  spyOnFrame(frame);
  await fromFrame(frame, { ...ready, inlineSource: true });
  fetchMock.mockResolvedValue({ ok: true, json: async () => sourceJson });

  fireEvent.click(sourceTab());
  const before = fetchMock.mock.calls.length;
  await fromFrame(frame, {
    type: 'hb-workbench:rejected',
    version: 1,
    reason: 'malformed',
  });
  await settle();

  expect(before).toBe(1);
  expect(replayFrame()).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith(
    '/workbench-source/react/tools',
    expect.anything(),
  );
  expect(document.querySelector('[data-highlighted]')).toBeTruthy();
});

test('blog image spacing leaves the workbench poster at the player height', () => {
  const css = readFileSync(
    join(import.meta.dirname, '../src/components/blog/BlogPostView.module.css'),
    'utf8',
  );
  const article = document.createElement('div');
  article.className = 'markdown';
  article.innerHTML =
    '<img><div data-component="workbench-panel"><div><img></div></div>';
  const [illustration, poster] = article.querySelectorAll('img');

  const selector =
    css.match(/(\.markdown img[^{}]+)\{\s*margin: 32px 0;/)?.[1].trim() ??
    'never';

  expect(illustration.matches(selector)).toBe(true);
  expect(poster.matches(selector)).toBe(false);
});

test('Live stays mounted and selected when resizing through the mobile breakpoint', () => {
  const { resize } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" />);
  fireEvent.click(liveTab());
  const live = document.querySelector('iframe[src*="embed=live"]');

  resize(true);
  expect(live?.isConnected).toBe(true);
  expect(liveTab().getAttribute('aria-selected')).toBe('true');
  resize(false);

  expect(document.querySelector('iframe[src*="embed=live"]')).toBe(live);
});

test('a guided frame owns Source alongside Steps and Inspect', async () => {
  const { intersect } = setup();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();

  await fromFrame(replayFrame() as HTMLIFrameElement, {
    ...ready,
    integratedViews: true,
    inlineSource: true,
  });

  expect(
    [...document.querySelectorAll('[role=tab]')].map((t) => t.textContent),
  ).toEqual(['Example', 'Live']);
});

test('fixed examples omit Live, and configurable simulations expose Scenarios', () => {
  setup();
  render(
    <>
      <WorkbenchPanel lesson="tool-grouping" sdk="angular" />
      <WorkbenchPanel lesson="http-retries" sdk="react" />
    </>,
  );

  const labels = [...document.querySelectorAll('[role=tab]')].map(
    (t) => t.textContent,
  );

  expect(labels).toEqual(['Example', 'Example', 'Scenarios']);
});

test('a sibling framework change cannot discard an in-flight reply when it completes', async () => {
  setup();
  const { getByRole } = render(
    <>
      <WorkbenchPanel lesson="prose" sdk="react" alternateSource={pageSource} />
      <WorkbenchPanel lesson="tools" sdk="react" alternateSource={pageSource} />
    </>,
  );
  fireEvent.click(liveTab());
  const frame = document.querySelector<HTMLIFrameElement>(
    'iframe[src*="embed=live"]',
  );
  if (!frame) throw new Error('No live session');
  const message = { type: 'hb-workbench:busy', version: 1 };
  await fromFrame(frame, { ...message, busy: true });
  openPopover(getByRole('button', { name: /framework for Tools/ }));
  const menu = getByRole('menu', { name: 'Tools framework' });

  const sdk = frame.src.includes('/react.html') ? 'angular' : 'react';
  fireEvent.click(menu.querySelectorAll('button')[sdk === 'angular' ? 1 : 0]);
  await fromFrame(frame, { ...message, busy: false });

  expect(frame.isConnected).toBe(true);
  expect(
    document
      .querySelectorAll('a[aria-label="Open full workbench"]')[1]
      .getAttribute('href'),
  ).toContain('/' + sdk + '.html');
});

test('integrated replay links the snippet on deferred and immediate See it run seeks', async () => {
  const { intersect } = setup();
  addSnippet();
  render(<WorkbenchPanel lesson="tools" sdk="react" source={pageSource} />);
  intersect();
  const frame = replayFrame() as HTMLIFrameElement;
  const post = spyOnFrame(frame);
  seeItRun('tool-call', 'code-example-0', { start: 3, end: 4 });

  await fromFrame(frame, {
    ...ready,
    inlineSource: true,
    integratedViews: true,
  });
  await fromFrame(frame, loaded);
  seeItRun('tool-call', 'code-example-0', { start: 6, end: 7 });

  expect(
    post.mock.calls
      .filter(([m]) => m.type === 'hb-workbench:seek')
      .map(([m]) => m.snippet),
  ).toEqual([
    { path: 'react/src/Workbench.tsx', start: 3, end: 4 },
    { path: 'react/src/Workbench.tsx', start: 6, end: 7 },
  ]);
});
