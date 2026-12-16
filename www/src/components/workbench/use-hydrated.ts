'use client';

import { useSyncExternalStore } from 'react';

const subscribeNever = () => () => undefined;

/** True once the browser can respond to interaction after hydration. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
