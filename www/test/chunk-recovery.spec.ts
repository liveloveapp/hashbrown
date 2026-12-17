// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from 'vitest';
import { chunkRecoveryScript } from '../src/lib/chunk-recovery';

function boot(type = 'navigate', priorStatus?: number, decodedBodySize = 0) {
  const reload = vi.fn();
  const host = document.createElement('iframe');
  document.body.append(host);
  onTestFinished(() => host.remove());
  const win = host.contentWindow;
  if (!win) throw new Error('Expected a mounted iframe');
  const doc = win.document;
  const location = { origin: 'https://hashbrown.dev', reload };
  const asset = location.origin + '/_next/static/chunks/runtime.js?dpl=old';
  if (priorStatus !== undefined) {
    const script = doc.createElement('script');
    script.src = asset;
    doc.head.append(script);
  }
  const performance = {
    getEntriesByType: (kind: string) =>
      kind === 'navigation'
        ? [{ type }]
        : [
            {
              name: asset,
              responseStatus: priorStatus,
              initiatorType: 'script',
              decodedBodySize,
            },
          ],
  };
  const state = vi
    .spyOn(doc, 'readyState', 'get')
    .mockReturnValue('interactive');
  const fail = (
    src = 'https://hashbrown.dev/_next/static/chunks/site.js?dpl=old',
  ) => {
    const script = doc.createElement('script');
    script.src = src;
    doc.head.append(script);
    script.dispatchEvent(new Event('error'));
  };
  new Function(
    'window',
    'document',
    'location',
    'performance',
    chunkRecoveryScript,
  )(win, doc, location, performance);
  return { reload, fail, doc, state };
}

test('a chunk that returned 404 before the streamed head finished still recovers', () => {
  const failed = boot('navigate', 404);
  const healthy = boot('navigate', 200);

  expect(failed.reload).toHaveBeenCalledTimes(1);
  expect(healthy.reload).not.toHaveBeenCalled();
});

test('an early dropped script connection recovers without retrying a populated response', () => {
  const dropped = boot('navigate', 0);
  const populated = boot('navigate', 0, 1024);

  expect(dropped.reload).toHaveBeenCalledTimes(1);
  expect(populated.reload).not.toHaveBeenCalled();
});

test('a missing first-party chunk retries initial navigation only once', () => {
  const { reload, fail } = boot();

  fail();
  fail();

  expect(reload).toHaveBeenCalledTimes(1);
});

test('a persistent missing chunk offers a single explicit reload without looping', () => {
  const { reload, fail, doc } = boot('reload');

  fail();
  fail();

  expect(reload).not.toHaveBeenCalled();
  expect(doc.querySelectorAll('[role="alert"] button')).toHaveLength(1);
  doc.querySelector('button')?.click();
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a later chunk failure never automatically discards an interactive session', () => {
  const { reload, fail, doc, state } = boot();
  state.mockReturnValue('complete');

  fail();

  expect(reload).not.toHaveBeenCalled();
  expect(doc.querySelector('[role="alert"]')?.textContent).toContain('Reload');
});

test('third-party and non-chunk scripts cannot trigger recovery', () => {
  const { reload, fail, doc } = boot();

  fail('https://other.example/_next/static/chunks/site.js');
  fail('https://hashbrown.dev/_/ingest/static/analytics.js');

  expect(reload).not.toHaveBeenCalled();
  expect(doc.querySelector('button')).toBeNull();
});
