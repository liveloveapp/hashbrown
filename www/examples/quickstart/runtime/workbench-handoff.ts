import type { WorkbenchEmbedMode } from './workbench-embed';

/** UI state only. Captures, application state and requests never travel between clients. */
export interface WorkbenchPosition {
  readonly pane: 'closed' | 'inspect' | 'source';
  readonly turn: number;
  readonly step: number;
  readonly draft?: {
    readonly text: string;
    readonly start: number;
    readonly end: number;
  };
}

const prefix = 'hb-workbench:handoff:';
const lifetime = 30_000;

function position(value: unknown): WorkbenchPosition | undefined {
  if (!value || typeof value !== 'object') return;
  const { pane, turn, step, draft } = value as WorkbenchPosition;
  if (pane !== 'closed' && pane !== 'inspect' && pane !== 'source') return;
  if (
    !Number.isSafeInteger(turn) ||
    !Number.isSafeInteger(step) ||
    turn < 0 ||
    step < 0
  )
    return;
  if (
    draft !== undefined &&
    (typeof draft?.text !== 'string' ||
      draft.text.length > 2000 ||
      !Number.isSafeInteger(draft.start) ||
      !Number.isSafeInteger(draft.end))
  )
    return;
  return { pane, turn, step, draft };
}

function key(
  id: string,
  lesson: string,
  mode: NonNullable<WorkbenchEmbedMode>,
) {
  return prefix + id + ':' + lesson + ':' + mode;
}

// The next document in the same tab takes this once. Never write on keystrokes.
function leave(name: string, state: WorkbenchPosition) {
  try {
    sessionStorage.setItem(
      name,
      JSON.stringify({ expires: Date.now() + lifetime, state }),
    );
  } catch {
    // Browsers can prohibit storage, particularly in embedded contexts.
  }
}

function take(name: string) {
  try {
    const now = Date.now();
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const entry = sessionStorage.key(i);
      if (!entry?.startsWith(prefix)) continue;
      const data = JSON.parse(sessionStorage.getItem(entry) ?? 'null');
      if (entry === name || !(data?.expires > now))
        sessionStorage.removeItem(entry);
      if (entry === name && data?.expires > now) return position(data.state);
    }
  } catch {
    // Invalid data or private mode leaves the lesson at its normal starting point.
  }
}

/** Prepare a same-tab framework change without putting user text into the link. */
export function switchWorkspace(
  link: HTMLAnchorElement,
  lesson: string,
  mode: NonNullable<WorkbenchEmbedMode>,
  state: WorkbenchPosition,
) {
  const id = crypto.randomUUID();
  leave(key(id, lesson, mode), state);
  link.hash = 'workspace=' + id;
}

/**
 * Restore the matching embedded frame or standalone lesson. Separate tabs
 * communicate only via a same-origin channel scoped to this panel and mode.
 * A new tab cannot read another tab's session storage.
 */
export function followWorkspace(
  lesson: string,
  embed: WorkbenchEmbedMode,
  mode: NonNullable<WorkbenchEmbedMode>,
  current: () => WorkbenchPosition,
  restore: (state: WorkbenchPosition) => void,
  signal: AbortSignal,
) {
  if (!embed && window.top !== window) return;
  const id = new URLSearchParams(location.hash.slice(1)).get('workspace');
  if (
    !id ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      id,
    )
  )
    return;
  const name = key(id, lesson, mode);
  if (!embed)
    history.replaceState(
      history.state,
      '',
      location.pathname + location.search,
    );
  const saved = take(name);
  if (saved) restore(saved);
  let channel: BroadcastChannel | undefined;
  if (embed) {
    window.addEventListener(
      'pagehide',
      (event) => {
        // A suspended history entry retains its own fields. Never leave a copy
        // of that draft behind or let detached frames answer future requests.
        if (event.persisted) return;
        channel?.close();
        leave(name, current());
      },
      { signal },
    );
  }
  if ((!embed && saved) || typeof BroadcastChannel === 'undefined') return;

  try {
    channel = new BroadcastChannel(name);
  } catch {
    return;
  }
  if (embed) {
    channel.onmessage = ({ data }) => {
      if (data === 'request') channel?.postMessage(current());
    };
    signal.addEventListener('abort', () => channel?.close(), { once: true });
    return;
  }
  const stop = () => {
    clearTimeout(timer);
    channel?.close();
  };
  const timer = setTimeout(stop, 3000);
  signal.addEventListener('abort', stop, { once: true });
  channel.onmessage = ({ data }) => {
    const state = position(data);
    if (!state || signal.aborted) return;
    stop();
    restore(state);
  };
  channel.postMessage('request');
}
