// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from 'vitest';
import { createSourcePane } from '../examples/quickstart/runtime/workbench-source-pane';
import {
  highlightWorkbenchSource,
  splitWorkbenchSource,
} from '../src/lib/workbench-source-files';

const full =
  '<pre><code><span data-line="1">only in full file</span>\n<span data-line="2">  useTool()</span></code></pre>';
const files = [
  {
    path: 'wrapper.ts',
    asset: 'wrapper',
    ranges: {
      call: { start: 2, end: 2, excerpt: { title: 'Tool', start: 2, end: 2 } },
    },
  },
  { path: 'helper.ts', asset: 'helper' },
];
const index = { files, excerpts: '<span data-line="2">  useTool()</span>' };
const response = (value: unknown) => ({ ok: true, json: async () => value });

function setup() {
  const controller = new AbortController();
  const source = createSourcePane('tools', 'react', controller.signal);
  const load = vi.fn().mockResolvedValueOnce(response(index));
  vi.stubGlobal('fetch', load);
  const view = () => source.pane.querySelector('.wb-result-file');
  const press = (name: string) =>
    Array.from(source.pane.querySelectorAll('button'))
      .find((button) => button.textContent === name)
      ?.click();
  return { ...source, controller, fetch: load, view, press };
}

test('only the numbered step lines ship up front and files shared by lessons share an asset', async () => {
  const tools = await highlightWorkbenchSource('tools', 'react');
  const prose = await highlightWorkbenchSource('prose', 'react');

  const { index, assets } = splitWorkbenchSource(tools);
  const other = splitWorkbenchSource(prose);

  expect(index.files[1].asset).toBe(other.index.files[1].asset);
  expect(JSON.stringify(index).length).toBeLessThan(
    JSON.stringify(tools).length / 10,
  );
  expect(index.excerpts).not.toContain('WorkbenchConversation');
  const template = document.createElement('template');
  template.innerHTML = index.excerpts;
  for (const range of Object.values(index.files[0].ranges ?? {})) {
    if (!range?.excerpt) continue;
    for (let line = range.excerpt.start; line <= range.excerpt.end; line++) {
      expect(
        template.content.querySelectorAll('[data-line="' + line + '"]'),
      ).toHaveLength(1);
    }
  }
  expect(assets.get(index.files[0].asset)).toBe(tools.files[0].html);
}, 30000);

test('Source can navigate and copy sparse excerpts without fetching unrelated files', async () => {
  const { load, fetch, press, view } = setup();
  const clipboard = { writeText: vi.fn() };
  vi.stubGlobal('navigator', { clipboard });
  fetch.mockResolvedValueOnce(response({ html: full }));

  await load();
  const hit = view()?.querySelector('.wb-source-hit')?.textContent;
  press('Copy');
  const requests = fetch.mock.calls.length;
  press('Full file');
  await vi.waitFor(() =>
    expect(view()?.textContent).toContain('only in full file'),
  );
  press('Step code');
  press('Full file');

  expect(hit).toBe('useTool()');
  expect(clipboard.writeText).toHaveBeenCalledWith('useTool()');
  expect(requests).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1][0]).toBe('/source/files/wrapper.json');
  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    '  useTool()',
  );
});

test('a late full-file response cannot overwrite another file or its step code', async () => {
  const { load, fetch, press, view, pane } = setup();
  let resolve!: (result: ReturnType<typeof response>) => void;
  fetch
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce(response({ html: '<pre>helper</pre>' }));
  await load();

  press('Full file');
  const select = pane.querySelector('select') as HTMLSelectElement;
  select.selectedIndex = 1;
  select.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(view()?.textContent).toBe('helper'));
  resolve(response({ html: full }));
  await new Promise((done) => setTimeout(done, 0));
  const value = view()?.textContent;
  press('Step code');

  expect(value).toBe('helper');
  expect(view()?.textContent).toBe('useTool()');
});

test('an unavailable file is retryable without losing the current excerpt', async () => {
  const { load, fetch, press, view, pane } = setup();
  fetch
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(response({ html: full }));
  await load();

  press('Full file');
  await vi.waitFor(() => expect(view()?.textContent).toContain('Try again'));
  const disabled = pane
    .querySelector('button:last-child')
    ?.hasAttribute('disabled');
  press('Try again');
  await vi.waitFor(() =>
    expect(view()?.textContent).toContain('only in full file'),
  );
  press('Step code');

  expect(disabled).toBe(true);
  expect(view()?.textContent).toBe('useTool()');
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('a docs snippet can select and highlight an auxiliary file before source loads', async () => {
  const { openSnippet, fetch, view, pane, focus } = setup();
  fetch.mockResolvedValueOnce(response({ html: full }));

  openSnippet({ path: 'helper.ts', start: 1, end: 2 });
  await vi.waitFor(() =>
    expect(view()?.querySelectorAll('.wb-source-hit')).toHaveLength(2),
  );
  const file = pane.querySelector('select')?.value;
  focus('prompt');
  const lines = view()?.querySelectorAll('.wb-source-hit').length;
  focus('call');

  expect(file).toBe('helper.ts');
  expect(lines).toBe(2);
  expect(fetch.mock.calls[1][0]).toBe('/source/files/helper.json');
  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    'useTool()',
  );
  expect(view()?.classList.contains('is-excerpt')).toBe(true);
});

test('only the latest valid docs snippet wins and step code cancels its highlight', async () => {
  const { openSnippet, fetch, view, load, press } = setup();
  fetch.mockResolvedValueOnce(response({ html: full }));
  await load();

  openSnippet({ path: 'wrapper.ts', start: 2, end: 2 });
  openSnippet({ path: 'wrapper.ts', start: 1, end: 1 });
  openSnippet({ path: 'missing.ts', start: 2, end: 2 });
  openSnippet({ path: 'helper.ts', start: 3, end: 1 });
  await vi.waitFor(() =>
    expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
      'only in full file',
    ),
  );
  press('Step code');
  const excerpt = view()?.querySelector('.wb-source-hit')?.textContent;
  press('Full file');

  expect(fetch).toHaveBeenCalledTimes(2);
  expect(excerpt).toBe('useTool()');
  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    '  useTool()',
  );
});

test('a focus change before snippet fetch completes keeps the new step visible', async () => {
  const { openSnippet, focus, fetch, view, load } = setup();
  fetch.mockResolvedValueOnce(response({ html: full }));
  await load();

  openSnippet({ path: 'helper.ts', start: 1, end: 2 });
  focus('call');
  await new Promise((done) => setTimeout(done, 0));

  expect(view()?.textContent).toBe('useTool()');
  expect(view()?.classList.contains('is-excerpt')).toBe(true);
});

test('retrying an expired hash refreshes the index and reopens the selected file by path', async () => {
  const { load, fetch, press, view, pane, openSnippet } = setup();
  fetch
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce(
      response({
        ...index,
        files: [
          files[0],
          { path: 'new.ts', asset: 'other' },
          { path: 'helper.ts', asset: 'fresh' },
        ],
      }),
    )
    .mockResolvedValueOnce(response({ html: full }));
  await load();

  openSnippet({ path: 'helper.ts', start: 1, end: 1 });
  await vi.waitFor(() => expect(view()?.textContent).toContain('Try again'));
  const before = fetch.mock.calls.length;
  press('Try again');
  await vi.waitFor(() =>
    expect(view()?.textContent).toContain('only in full file'),
  );

  expect(before).toBe(2);
  expect(fetch.mock.calls[2]).toEqual([
    '/source/tools-react.json',
    expect.objectContaining({ cache: 'reload' }),
  ]);
  expect(fetch.mock.calls[3][0]).toBe('/source/files/fresh.json');
  expect(pane.querySelector('select')?.value).toBe('helper.ts');
  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    'only in full file',
  );
});

for (const request of ['index', 'file']) {
  test(
    'a stalled Source ' + request + ' times out and offers a retry',
    async () => {
      vi.useFakeTimers();
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const { load, fetch, press, pane, controller } = setup();
      if (request === 'file') await load();
      fetch
        .mockReset()
        .mockImplementation(
          (_url, { signal }) =>
            new Promise((_resolve, reject) =>
              signal.addEventListener('abort', () =>
                reject(new Error('timeout')),
              ),
            ),
        );

      if (request === 'index') void load();
      else press('Full file');
      await vi.advanceTimersByTimeAsync(30001);

      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
      expect(controller.signal.aborted).toBe(false);
      expect(pane.textContent).toContain('Try again');
    },
  );
}

test('Step code follows the file for each actor even when the same line number appears twice', async () => {
  const { load, fetch, press, view, pane, focus } = setup();
  const other = '<span data-line="2">executeOnServer()</span>';
  fetch
    .mockReset()
    .mockResolvedValueOnce(
      response({
        ...index,
        files: [
          files[0],
          {
            ...files[1],
            ranges: {
              handler: {
                start: 2,
                end: 2,
                excerpt: { start: 2, end: 2, title: 'Handle on the server' },
              },
            },
            excerpts: other,
          },
        ],
      }),
    )
    .mockResolvedValueOnce(response({ html: other }));
  await load();

  focus('handler');
  const server = view()?.querySelector('.wb-source-hit')?.textContent;
  const count = fetch.mock.calls.length;
  press('Full file');
  await vi.waitFor(() => expect(view()?.textContent).toBe('executeOnServer()'));
  const selected = pane.querySelector('select')?.value;
  press('Step code');
  focus('call');

  expect(server).toBe('executeOnServer()');
  expect(count).toBe(1);
  expect(selected).toBe('helper.ts');
  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    'useTool()',
  );
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('newly inserted source lines pulse only when motion is allowed', async () => {
  const { load, view } = setup();
  const animate = vi.fn();
  const old = Element.prototype.animate;
  Element.prototype.animate = animate;
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
  onTestFinished(() => {
    Element.prototype.animate = old;
    vi.unstubAllGlobals();
  });

  await load();
  const count = animate.mock.calls.length;
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
  await setup().load();

  expect(view()?.querySelector('.wb-source-hit')?.textContent).toBe(
    'useTool()',
  );
  expect(count).toBe(1);
  expect(animate).toHaveBeenCalledTimes(1);
});

test('Tools starts with a focused, copyable lesson and links to the real highlighted implementation', async () => {
  const { load, fetch, view, focus, press } = setup();
  const source = await highlightWorkbenchSource('tools', 'react');
  const { index, assets } = splitWorkbenchSource(source);
  const clipboard = { writeText: vi.fn() };
  vi.stubGlobal('navigator', { clipboard });
  fetch
    .mockReset()
    .mockResolvedValueOnce(response(index))
    .mockResolvedValueOnce(
      response({ html: assets.get(index.files[0].asset) }),
    );

  await load();
  focus('continuation');
  const snippet = view()?.textContent;
  const hit = view()?.querySelector('.wb-source-hit')?.textContent;
  press('Copy');
  press('Full file');
  await vi.waitFor(() => expect(view()?.textContent).toContain('first-plan'));
  const implementation = view()?.querySelector('.wb-source-hit')?.textContent;
  press('Step code');

  expect(hit).toContain('tools: [readContext]');
  expect(snippet).not.toContain('first-plan');
  expect(snippet).toContain('useUiChat(');
  expect(clipboard.writeText).toHaveBeenCalledWith(snippet);
  expect(implementation).toContain('first-plan');
  expect(view()?.textContent).toEqual(snippet);
}, 30000);

test('narrowing the source pane brings a rewrapped highlight back into view', async () => {
  let resize: (() => void) | undefined;
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = vi.fn();
      disconnect = disconnect;
    },
  );
  const { load, view, controller } = setup();
  await load();
  const scroller = view() as HTMLElement;
  const line = scroller.querySelector('.wb-source-hit') as HTMLElement;
  Object.defineProperty(scroller, 'clientHeight', { value: 112 });
  Object.defineProperty(line, 'offsetTop', { value: 245 });

  resize?.();
  controller.abort();

  expect(scroller.scrollTop).toBeGreaterThan(245 - 112);
  expect(scroller.scrollTop).toBeLessThanOrEqual(245);
  expect(disconnect).toHaveBeenCalledOnce();
});

test('a linked replay shows step code first and opens the exact linked file range once', async () => {
  const { linkSnippet, load, press, fetch, view, pane } = setup();
  fetch
    .mockResolvedValueOnce(response({ html: full }))
    .mockResolvedValueOnce(response({ html: full }));

  linkSnippet('call', { path: 'helper.ts', start: 1, end: 2 });
  expect(fetch).not.toHaveBeenCalled();
  await load();
  const first = view()?.textContent;
  press('Full file');
  await vi.waitFor(() =>
    expect(view()?.querySelectorAll('.wb-source-hit')).toHaveLength(2),
  );
  const selected = pane.querySelector('select')?.value;
  press('Step code');
  press('Full file');

  expect(first).toBe('useTool()');
  expect(selected).toBe('helper.ts');
  await vi.waitFor(() =>
    expect(view()?.querySelectorAll('.wb-source-hit')).toHaveLength(1),
  );
  expect(pane.querySelector('select')?.value).toBe('wrapper.ts');
});

test('a step change discards a linked range before full file is opened', async () => {
  const { linkSnippet, focus, load, press, fetch, pane } = setup();
  fetch.mockResolvedValueOnce(response({ html: full }));

  linkSnippet('prompt', { path: 'helper.ts', start: 1, end: 2 });
  focus('call');
  await load();
  press('Full file');

  expect(pane.querySelector('select')?.value).toBe('wrapper.ts');
  expect(fetch.mock.calls[1][0]).toBe('/source/files/wrapper.json');
});
