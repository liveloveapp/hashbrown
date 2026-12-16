// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, onTestFinished, test, vi } from 'vitest';
import {
  GITHUB_STAR_COUNT_KEY,
  GitHubStarButton,
} from '../../src/components/site/GitHubStarButton';

test.each([200, 204])(
  'the visible star button refreshes only once across pages after a %i response',
  async (status) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let show: () => void = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(
          callback: (entries: Partial<IntersectionObserverEntry>[]) => void,
        ) {
          show = () => callback([{ isIntersecting: true }]);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const request = vi.fn(async () =>
      status === 200
        ? Response.json({ stars: 42 })
        : new Response(null, { status: 204 }),
    );
    vi.stubGlobal('fetch', request);
    const container = document.createElement('div');
    const root = createRoot(container);
    localStorage.setItem(GITHUB_STAR_COUNT_KEY, '18');
    onTestFinished(() => {
      act(() => root.unmount());
      localStorage.clear();
    });

    await act(async () => root.render(<GitHubStarButton key="first" />));
    expect(request).not.toHaveBeenCalled();
    await act(async () => show());
    await act(async () => root.render(<GitHubStarButton key="second" />));
    await act(async () => show());

    expect(request).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(status === 200 ? '42' : '18');
  },
);
