import type { DocsFramework } from './events';

export const receiptKey = 'hb.quickstart.v2';

/** Consume the local app's single-use handoff. Ignore stale or malformed data. */
export function takeReceipt(sdk: DocsFramework): string | undefined {
  try {
    const raw = sessionStorage.getItem(receiptKey);
    if (!raw) return;
    sessionStorage.removeItem(receiptKey);
    const value = JSON.parse(raw);
    const age = Date.now() - value.at;
    if (
      value.sdk === sdk &&
      Number.isSafeInteger(value.at) &&
      age >= 0 &&
      age < 60000 &&
      typeof value.digest === 'string' &&
      /^[a-f0-9]{64}$/.test(value.digest)
    )
      return value.digest;
  } catch {
    // Storage may be blocked. The next lesson is always available.
  }
}
