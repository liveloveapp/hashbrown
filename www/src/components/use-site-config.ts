'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  rememberFramework,
  savedFramework,
} from '../../examples/quickstart/runtime/workbench-sdk';
import {
  APP_CONFIG_STORAGE_KEY,
  type AppConfig,
  parseStoredAppConfig,
} from '../lib/site-config';

const listeners = new Set<() => void>();
let memory: string | null = null;

function readRaw(): string | null {
  if (memory !== null) return memory;
  try {
    return globalThis.localStorage?.getItem(APP_CONFIG_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function store(config: AppConfig) {
  const raw = JSON.stringify(config);
  try {
    localStorage.setItem(APP_CONFIG_STORAGE_KEY, raw);
    memory = null;
  } catch {
    // Browser persistence can be blocked. All subscribers still share one choice.
    memory = raw;
  }
}

function notify() {
  listeners.forEach((listener) => listener());
}

// Workbench and docs have separate localStorage. Share only the SDK; keep the
// provider and backend on the site. Import a legacy preference on first visit.
function syncFramework() {
  const sdk = savedFramework();
  const raw = readRaw();
  const config = parseStoredAppConfig(raw);
  if (sdk && (!raw || sdk !== config.sdk)) {
    store({ ...config, sdk });
    notify();
  } else if (!sdk && raw) {
    rememberFramework(config.sdk);
  }
}

function onStorage(event: StorageEvent) {
  if (event.key === null || event.key === APP_CONFIG_STORAGE_KEY) {
    memory = null;
    notify();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    syncFramework();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', syncFramework);
    window.addEventListener('pageshow', syncFramework);
    window.cookieStore?.addEventListener('change', syncFramework);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', syncFramework);
      window.removeEventListener('pageshow', syncFramework);
      window.cookieStore?.removeEventListener('change', syncFramework);
    }
  };
}

const getServerSnapshot = () => null;

/** The value returned by {@link useSiteConfig}. */
export interface SiteConfigState {
  /** The current preferences; defaults on the server and before hydration. */
  config: AppConfig;
  /** Whether this browser has a preference, including a session-only choice. */
  isStored: boolean;
  /** Merge `patch` into the stored preferences and notify every subscriber. */
  update: (patch: Partial<AppConfig>) => void;
}

/**
 * Read and update the site preferences kept in `localStorage` under the
 * Angular site's key. The server snapshot is "nothing stored", so server and
 * hydration renders use the defaults and the stored value applies right after.
 */
export function useSiteConfig(): SiteConfigState {
  const raw = useSyncExternalStore(subscribe, readRaw, getServerSnapshot);
  const config = useMemo(() => parseStoredAppConfig(raw), [raw]);
  const update = useCallback((patch: Partial<AppConfig>) => {
    store({ ...parseStoredAppConfig(readRaw()), ...patch });
    if (patch.sdk) rememberFramework(patch.sdk);
    notify();
  }, []);

  return { config, isStored: raw !== null, update };
}
