// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { StrictMode } from 'react';
import posthog from 'posthog-js';
import { expect, test, vi } from 'vitest';
import { StreamReceipt } from '../../src/components/docs/StreamReceipt';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
const digest = 'a'.repeat(64);
const key = 'hb.quickstart.v2';

test.each(['angular', 'react'] as const)(
  '%s only consumes a matching fresh receipt once',
  (sdk) => {
    window.history.replaceState(null, '', `/docs/${sdk}/concept/ai-basics`);
    sessionStorage.setItem(
      key,
      JSON.stringify({ sdk, digest, at: Date.now() }),
    );
    try {
      const view = render(
        <StrictMode>
          <StreamReceipt sdk={sdk} />
        </StrictMode>,
      );
      view.unmount();
      render(<StreamReceipt sdk={sdk} />);

      expect(sessionStorage.getItem(key)).toBeNull();
      expect(posthog.capture).toHaveBeenCalledTimes(1);
      expect(posthog.capture).toHaveBeenCalledWith('docs:quickstart_receipt', {
        framework: sdk,
        source_page: `/docs/${sdk}/concept/ai-basics`,
        stream_receipt: digest,
      });
    } finally {
      cleanup();
      sessionStorage.clear();
    }
  },
);

test('direct visits, malformed data, other SDKs and old reports never count', () => {
  const valid = { sdk: 'react', digest, at: Date.now() };
  try {
    for (const value of [
      null,
      '{',
      JSON.stringify({ ...valid, sdk: 'angular' }),
      JSON.stringify({ ...valid, digest: 'private' }),
      JSON.stringify({ ...valid, at: Date.now() - 900000 }),
    ]) {
      if (value) sessionStorage.setItem(key, value);
      render(<StreamReceipt sdk="react" />).unmount();
    }
    expect(posthog.capture).not.toHaveBeenCalled();
  } finally {
    cleanup();
    sessionStorage.clear();
  }
});
