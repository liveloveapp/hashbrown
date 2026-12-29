// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import { SearchOverlay } from '../../src/components/search/SearchOverlay';
// Keep panel compilation outside the deadlines for dialog interaction tests.
import '../../src/components/search/SearchPanel';
import { SEARCH_OVERLAY_OPEN_EVENT } from '../../src/components/site/links';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const INDEX = {
  sitemap:
    '|url|title|description|\n|---|---|---|\n|/docs/react/concept/components|Components|Expose components|',
  apiReferences:
    '|url|symbol|kind|package|\n|---|---|---|---|\n|/api/react/useUiChat|useUiChat|Function|@hashbrownai/react|',
};

/** Allow React's lazy boundary to resolve when the dialog opens. */
const LAZY_LOAD = { timeout: 10_000 };

/** Stub index and chat responses for the lifetime of one overlay. */
function stubFetch(
  indexResponse: () => Response = () => Response.json(INDEX),
  chatResponse?: () => Response,
) {
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const chatBodies: string[] = [];
  const fetchMock = vi.fn(
    async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === '/_/search-index') {
        return indexResponse();
      }
      chatBodies.push(String(init?.body ?? ''));
      return chatResponse?.() ?? new Promise<Response>(() => undefined);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, chatBodies };
}

function mount(): { trigger: HTMLButtonElement } {
  const trigger = document.createElement('button');
  trigger.textContent = 'Search';
  const container = document.createElement('div');
  document.body.replaceChildren(trigger, container);
  const root = createRoot(container);
  // Keep jsdom and fetch alive while React drains passive effects, including
  // those from the final test in this file.
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    trigger.remove();
  });
  act(() => root.render(<SearchOverlay />));
  return { trigger };
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const queryInput = () =>
  document.querySelector<HTMLInputElement>('input[name="query"]');

/** Open search and wait for the lazily loaded panel to show. */
async function open() {
  await act(async () => {
    window.dispatchEvent(new CustomEvent(SEARCH_OVERLAY_OPEN_EVENT));
  });
  await vi.waitFor(() => expect(dialog()).not.toBeNull(), LAZY_LOAD);
}

function type(value: string) {
  const input = queryInput();
  if (!input) {
    throw new Error('no query input');
  }
  act(() => {
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setValue?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

test('is closed until something asks it to open', () => {
  stubFetch();

  mount();

  expect(dialog()).toBeNull();
});

test(
  'the open event shows a modal dialog and focuses the query',
  async () => {
    stubFetch();
    mount();

    await open();

    expect(dialog()?.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(queryInput());
    expect(queryInput()?.closest('form.ph-no-capture')).toBeTruthy();
    expect(document.querySelector('label')?.textContent?.trim()).toBe(
      'Search query',
    );
  },
  LAZY_LOAD.timeout,
);

test('⌘K opens it', async () => {
  stubFetch();
  mount();

  await act(async () => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'k',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });

  await vi.waitFor(() => expect(dialog()).not.toBeNull(), LAZY_LOAD);
});

test('Escape closes it and returns focus to where it was', async () => {
  stubFetch();
  const { trigger } = mount();
  trigger.focus();
  await open();

  act(() => {
    queryInput()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  });

  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test('clicking outside the panel closes it', async () => {
  stubFetch();
  mount();
  await open();

  act(() => {
    dialog()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

  expect(dialog()).toBeNull();
});

test('loads the index once, when first opened', async () => {
  const { fetchMock } = stubFetch();
  mount();

  await open();
  act(() => {
    queryInput()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  });
  await open();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe('/_/search-index');
});

test('submitting sends the query and the index to the chat endpoint', async () => {
  const { chatBodies } = stubFetch();
  mount();
  await open();
  type('expose a component');

  await act(async () => {
    queryInput()?.form?.requestSubmit();
  });
  await vi.waitFor(() => expect(chatBodies).toHaveLength(1));

  expect(chatBodies[0]).toContain('{\\"query\\":\\"expose a component\\"}');
  expect(chatBodies[0]).toContain('/api/react/useUiChat');
  expect(chatBodies[0]).toContain('/docs/react/concept/components');
  expect(
    document.querySelector('button[aria-label="Cancel search"]'),
  ).not.toBeNull();
});

test('the clear button empties the query and refocuses it', async () => {
  stubFetch();
  mount();
  await open();
  type('hashbrown');
  const clear = document.querySelector<HTMLButtonElement>(
    'button[aria-label="Clear search"]',
  );

  act(() => clear?.click());

  expect(queryInput()?.value).toBe('');
  expect(document.activeElement).toBe(queryInput());
  expect(
    document.querySelector('button[aria-label="Clear search"]'),
  ).toBeNull();
});

test('says so when the index fails to load, and keeps search disabled', async () => {
  stubFetch(() => new Response('nope', { status: 500 }));
  mount();

  await open();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alert"]')).not.toBeNull(),
  );

  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    'Search couldn’t load',
  );
  expect(
    document.querySelector<HTMLButtonElement>('button[type="submit"]')
      ?.disabled,
  ).toBe(true);
});

test('a visible close control returns focus without a keyboard', async () => {
  stubFetch();
  const { trigger } = mount();
  trigger.focus();
  await open();

  act(() =>
    document
      .querySelector<HTMLButtonElement>('[aria-label="Close search"]')
      ?.click(),
  );

  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test('blank queries and duplicate submissions never send a second request', async () => {
  const { chatBodies } = stubFetch();
  mount();
  await open();
  type('   ');

  await act(async () => queryInput()?.form?.requestSubmit());

  expect(chatBodies).toHaveLength(0);
  type('tools');
  await act(async () => queryInput()?.form?.requestSubmit());
  await vi.waitFor(() => expect(chatBodies).toHaveLength(1));
  expect(
    queryInput()?.form?.querySelector('button[type="submit"]:disabled'),
  ).not.toBeNull();
});

/** Flush the runtime's deferred error notifications inside React's act scope. */
async function submitFailedSearch() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => {
      queryInput()?.form?.requestSubmit();
      await vi.runAllTimersAsync();
    });
  } finally {
    vi.useRealTimers();
  }
}

test('a failed search stream still lets readers follow an API match', async () => {
  stubFetch(
    undefined,
    () =>
      new Response(
        'data: {"type":"RUN_ERROR","message":"Model unavailable"}\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } },
      ),
  );
  mount();
  await open();
  type('useUiChat React');

  await submitFailedSearch();
  await vi.waitFor(() =>
    expect(dialog()?.querySelector('[role="status"]')).not.toBeNull(),
  );

  const match = dialog()?.querySelector('a');
  expect(match?.getAttribute('href')).toBe('/api/react/useUiChat');
  expect(match?.textContent).toContain('useUiChat');
  expect(dialog()?.textContent).not.toContain('Model unavailable');
  act(() => {
    match?.addEventListener('click', (e) => e.preventDefault());
    match?.click();
  });
  expect(dialog()).toBeNull();
});

test('keyword results can be refined and cleared when chat is offline', async () => {
  stubFetch(undefined, () => new Response(null, { status: 503 }));
  mount();
  await open();
  type('components');

  await submitFailedSearch();
  await vi.waitFor(() => expect(dialog()?.querySelector('a')).not.toBeNull());

  expect(dialog()?.querySelector('a')?.getAttribute('href')).toBe(
    '/docs/react/concept/components',
  );
  type('missing-symbol-xyz');
  expect(dialog()?.querySelector('a')).toBeNull();
  expect(dialog()?.textContent).toContain('No keyword matches');
  type('');
  expect(dialog()?.querySelector('[role="status"]')).toBeNull();
});

test('keyword search ranks an exact qualified API name above partial matches', async () => {
  const index = {
    ...INDEX,
    apiReferences: [
      INDEX.apiReferences,
      '|/api/core/s.StringType|s.StringType|Interface|@hashbrownai/core|',
      '|/api/core/s.string|s.string|Function|@hashbrownai/core|',
    ].join('\n'),
  };
  stubFetch(
    () => Response.json(index),
    () => new Response(null, { status: 503 }),
  );
  mount();
  await open();
  type(' S.STRING ');

  await submitFailedSearch();
  await vi.waitFor(() => expect(dialog()?.querySelector('a')).not.toBeNull());

  expect(dialog()?.querySelector('a')?.getAttribute('href')).toBe(
    '/api/core/s.string',
  );
});

test('an open overlay releases its root and listeners before jsdom teardown', async () => {
  // Vitest finishes in reverse registration order, after the mount cleanup.
  onTestFinished(async () => {
    expect(dialog()).toBeNull();
    expect(document.body.childElementCount).toBe(0);
    await act(async () => {
      window.dispatchEvent(new CustomEvent(SEARCH_OVERLAY_OPEN_EVENT));
    });
    expect(dialog()).toBeNull();
  });
  stubFetch();
  mount();

  await open();

  expect(dialog()).not.toBeNull();
});
