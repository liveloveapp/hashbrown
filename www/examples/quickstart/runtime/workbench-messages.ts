import type { WorkbenchSourceSnippet } from './workbench-source-pane';
import type { SourceFocus } from './workbench-source-focus';
import type { WorkbenchStore } from './workbench';
import {
  isRecord,
  parseWorkbenchCapture,
  WORKBENCH_CAPTURE_VERSION,
  type WorkbenchCapture,
  type WorkbenchCaptureMilestone,
} from './workbench-capture';
import type { WorkbenchLesson, WorkbenchLessonId } from './workbench-lessons';
import { matchesWorkbenchDocsOrigin } from './workbench-origins';
import { workbenchMilestones } from './workbench-timeline';

/** The current docs ↔ workbench message protocol version. */
export const WORKBENCH_MESSAGE_VERSION = 1;

/** A message a docs page sends to an embedded workbench. */
export type WorkbenchParentMessage =
  | {
      type: 'hb-workbench:source';
      version: 1;
      open: boolean;
      snippet?: WorkbenchSourceSnippet;
    }
  | { type: 'hb-workbench:measure'; version: 1 }
  | { type: 'hb-workbench:load'; version: 1; capture: WorkbenchCapture }
  | {
      type: 'hb-workbench:seek';
      version: 1;
      milestone: string;
      snippet?: WorkbenchSourceSnippet;
    }
  | { type: 'hb-workbench:autoplay'; version: 1; active: boolean }
  | { type: 'hb-workbench:play'; version: 1 };

/** A message an embedded workbench sends to its docs page. */
export type WorkbenchChildMessage =
  | { type: 'hb-workbench:busy'; version: 1; busy: boolean }
  | { type: 'hb-workbench:source-closed'; version: 1 }
  | { type: 'hb-workbench:focus'; version: 1; focus: SourceFocus }
  | { type: 'hb-workbench:size'; version: 1; height: number }
  | {
      type: 'hb-workbench:ready';
      inlineSource?: boolean;
      integratedViews?: boolean;
      version: 1;
      mode: 'replay' | 'live';
      lesson: WorkbenchLessonId;
      framework: 'react' | 'angular';
    }
  | {
      type: 'hb-workbench:loaded';
      version: 1;
      milestones: readonly { id: string; label: string }[];
      commit: string | null;
    }
  | {
      type: 'hb-workbench:rejected';
      version: 1;
      /**
       * Why a message was refused: `version`, `lesson` and `malformed` refuse
       * a `load`; `milestone` refuses a `seek` to an id the loaded capture
       * does not have, and leaves the replay where it was.
       */
      reason: 'version' | 'lesson' | 'malformed' | 'milestone';
    }
  | {
      type: 'hb-workbench:state';
      version: 1;
      mode: 'replay' | 'live';
      milestone: string | null;
      playing: boolean;
    };

/**
 * Whether a docs page at this origin may drive the workbench: the docs site,
 * a one-label Vercel preview, or a localhost dev server with a port. The
 * same list (`WORKBENCH_DOCS_ORIGINS`) sets the hosted workbench's
 * `frame-ancestors`.
 *
 * @param origin - A `MessageEvent.origin`.
 */
export function isAllowedParentOrigin(origin: string): boolean {
  return matchesWorkbenchDocsOrigin(origin);
}

function parseSnippet(value: unknown): WorkbenchSourceSnippet | undefined {
  if (!isRecord(value)) return;
  const { path, start, end } = value;
  if (
    typeof path !== 'string' ||
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 1 ||
    end < start
  )
    return;
  return { path, start, end };
}

/**
 * Validates untrusted message data from a parent page.
 *
 * @param data - A `MessageEvent.data` value.
 * @returns The typed message, or null for anything else (including a `load`
 * whose capture is invalid).
 */
export function parseWorkbenchParentMessage(
  data: unknown,
): WorkbenchParentMessage | null {
  if (!isRecord(data) || data['version'] !== WORKBENCH_MESSAGE_VERSION) {
    return null;
  }
  switch (data['type']) {
    case 'hb-workbench:source': {
      const open = data['open'];
      if (typeof open !== 'boolean') return null;
      const snippet = data['snippet'];
      if (snippet === undefined)
        return { type: data['type'], version: 1, open };
      const range = parseSnippet(snippet);
      if (!open || !range) return null;
      return { type: data['type'], version: 1, open, snippet: range };
    }
    case 'hb-workbench:measure':
      return { type: data['type'], version: 1 };
    case 'hb-workbench:load': {
      const capture = parseWorkbenchCapture(data['capture']);
      return capture ? { type: data['type'], version: 1, capture } : null;
    }
    case 'hb-workbench:seek': {
      const milestone = data['milestone'];
      if (typeof milestone !== 'string') return null;
      const snippet = parseSnippet(data['snippet']);
      if (data['snippet'] !== undefined && !snippet) return null;
      return {
        type: data['type'],
        version: 1,
        milestone,
        ...(snippet ? { snippet } : {}),
      };
    }
    case 'hb-workbench:autoplay':
      return typeof data['active'] === 'boolean'
        ? { type: data['type'], version: 1, active: data['active'] }
        : null;
    case 'hb-workbench:play':
      return { type: data['type'], version: 1 };
    default:
      return null;
  }
}

/**
 * Why a `load` was refused; a wrong message or capture version wins, and a
 * capture from another lesson or framework is a lesson mismatch.
 */
function loadRejection(
  data: Record<string, unknown>,
  capture: WorkbenchCapture | null,
  lesson: WorkbenchLessonId,
  framework: 'react' | 'angular',
): 'version' | 'lesson' | 'malformed' | null {
  const raw = data['capture'];
  const captureVersion = isRecord(raw) ? raw['version'] : undefined;
  if (
    data['version'] !== WORKBENCH_MESSAGE_VERSION ||
    (captureVersion !== undefined &&
      captureVersion !== WORKBENCH_CAPTURE_VERSION)
  )
    return 'version';
  if (!capture) return 'malformed';
  return capture.lesson === lesson && capture.framework === framework
    ? null
    : 'lesson';
}

/** What an embedded mount exposes to the message protocol. */
export interface WorkbenchMessageHost {
  readonly mode: 'replay' | 'live';
  readonly lesson: WorkbenchLessonId;
  readonly framework: 'react' | 'angular';
  readonly format?: WorkbenchLesson['format'];
  readonly store: WorkbenchStore;
  readonly isPlaying: () => boolean;
  readonly play: () => void;
  /** Viewport-triggered teaching steps, separate from raw event playback. */
  readonly autoplay?: (active: boolean) => void;
  readonly pause: () => void;
  /** Retain the docs range for Full file without opening the code pane. */
  readonly linkSource?: (snippet: WorkbenchSourceSnippet) => void;
  readonly showSource?: (
    open: boolean,
    snippet?: WorkbenchSourceSnippet,
  ) => void;
  readonly measure?: () => number;
  /** Called with the capture's commit once its events have loaded. */
  readonly loaded: (commit: string | null) => void;
}

/** The attached protocol: report playback changes the store cannot see. */
export interface WorkbenchMessages {
  /** Return the parent to the current run after leaving the code view. */
  readonly sourceClosed: () => void;
  /** Post only a known source location, never prompt or model text. */
  readonly focus: (focus: SourceFocus) => void;
  /** Report the recorded panel's intrinsic height to its host. */
  readonly resize: (height: number) => void;
  /** Call when playback starts or stops outside a parent message. */
  readonly playbackChanged: () => void;
  readonly dispose: () => void;
}

/**
 * Lets the parent docs page drive an embedded workbench. Posts `ready` to
 * any origin, then accepts messages only from `window.parent` at an allowed
 * origin, and posts every later message to that origin alone.
 *
 * @param host - The embedded mount's store, lesson and playback controls.
 */
export function attachWorkbenchMessages(
  host: WorkbenchMessageHost,
): WorkbenchMessages {
  const parent = window.parent;
  let parentOrigin: string | null = null;
  // The loaded capture's recorded milestones, or computed when it has none.
  let milestones: readonly WorkbenchCaptureMilestone[] | null = null;
  const post = (message: WorkbenchChildMessage) => {
    if (parentOrigin) parent.postMessage(message, parentOrigin);
  };
  const currentMilestones = () =>
    milestones ??
    workbenchMilestones(host.store.getSnapshot().events, host.format);
  const activeMilestone = () => {
    const snapshot = host.store.getSnapshot();
    const index = snapshot.cursor ?? snapshot.events.length - 1;
    return (
      currentMilestones()
        .filter((item) => item.index <= index)
        .at(-1)?.id ?? null
    );
  };
  const postState = () =>
    post({
      type: 'hb-workbench:state',
      version: 1,
      mode: host.mode,
      milestone: activeMilestone(),
      playing: host.isPlaying(),
    });
  const replaying = () =>
    host.mode === 'replay' && host.store.getSnapshot().readOnly;
  let cursor = host.store.getSnapshot().cursor;
  // Cursor moves we cause report once, after the action, not per notify.
  let acting = false;
  const act = (action: () => void) => {
    acting = true;
    try {
      action();
    } finally {
      acting = false;
      cursor = host.store.getSnapshot().cursor;
    }
  };

  let busy = false;
  const reportBusy = () => {
    if (!parentOrigin || host.mode !== 'live') return;
    const next = host.store.getSnapshot().status === 'loading';
    if (busy === next) return;
    busy = next;
    post({ type: 'hb-workbench:busy', version: 1, busy });
  };
  const onMessage = (event: MessageEvent) => {
    if (event.source !== parent || !isAllowedParentOrigin(event.origin)) return;
    const data: unknown = event.data;
    if (!isRecord(data) || typeof data['type'] !== 'string') return;
    if (!data['type'].startsWith('hb-workbench:')) return;
    parentOrigin = event.origin;
    reportBusy();
    const message = parseWorkbenchParentMessage(data);
    if (message?.type === 'hb-workbench:source') {
      host.showSource?.(message.open, message.snippet);
      return;
    }
    if (message?.type === 'hb-workbench:measure') {
      const height = host.measure?.();
      if (height) post({ type: 'hb-workbench:size', version: 1, height });
      return;
    }
    if (data['type'] === 'hb-workbench:load') {
      if (host.mode !== 'replay') return;
      const capture =
        message?.type === 'hb-workbench:load' ? message.capture : null;
      const reason = loadRejection(data, capture, host.lesson, host.framework);
      if (reason || !capture) {
        post({
          type: 'hb-workbench:rejected',
          version: 1,
          reason: reason ?? 'malformed',
        });
        return;
      }
      const before = host.store.getSnapshot();
      let failed = false;
      try {
        act(() => {
          host.pause();
          host.store.load(capture.events);
        });
      } catch {
        // Loading renders synchronously; a throw there leaves no commit.
        failed = true;
      }
      const after = host.store.getSnapshot();
      // The store refuses empty traces (and loads during a live run).
      if (
        failed ||
        after === before ||
        !after.readOnly ||
        !after.events.length
      ) {
        post({
          type: 'hb-workbench:rejected',
          version: 1,
          reason: 'malformed',
        });
        return;
      }
      milestones =
        capture.milestones ??
        workbenchMilestones(capture.events, host.format).map(
          ({ id, index, label }) => ({ id, index, label }),
        );
      act(() => host.loaded(capture.commit));
      post({
        type: 'hb-workbench:loaded',
        version: 1,
        milestones: milestones.map(({ id, label }) => ({ id, label })),
        commit: capture.commit,
      });
      return;
    }
    if (!message || !replaying()) return;
    if (message.type === 'hb-workbench:seek') {
      const milestone = currentMilestones().find(
        (item) => item.id === message.milestone,
      );
      if (!milestone) {
        post({
          type: 'hb-workbench:rejected',
          version: 1,
          reason: 'milestone',
        });
        return;
      }
      act(() => {
        host.pause();
        host.store.seek(milestone.index);
        if (message.snippet) host.linkSource?.(message.snippet);
      });
      postState();
      return;
    }
    if (message.type === 'hb-workbench:autoplay') {
      host.autoplay?.(message.active);
      return;
    }
    if (message.type === 'hb-workbench:play') {
      if (!host.isPlaying()) act(host.play);
      postState();
    }
  };

  // Report cursor moves (playback, scrubbing) once a parent has spoken.
  const unsubscribe = host.store.subscribe(() => {
    reportBusy();
    const next = host.store.getSnapshot().cursor;
    if (acting || next === cursor) return;
    cursor = next;
    if (replaying()) postState();
  });

  window.addEventListener('message', onMessage);
  parent.postMessage(
    {
      type: 'hb-workbench:ready',
      ...(host.showSource ? { inlineSource: true, integratedViews: true } : {}),
      version: 1,
      mode: host.mode,
      lesson: host.lesson,
      framework: host.framework,
    } satisfies WorkbenchChildMessage,
    '*',
  );
  // A load can synchronously select the initial frame and then the final
  // answer. Send a single location after the load/seek acknowledgement.
  let pendingFocus: SourceFocus | undefined;
  return {
    sourceClosed: () =>
      post({ type: 'hb-workbench:source-closed', version: 1 }),
    focus: (focus) => {
      if (!parentOrigin) return;
      if (!pendingFocus)
        queueMicrotask(() => {
          if (pendingFocus)
            post({
              type: 'hb-workbench:focus',
              version: 1,
              focus: pendingFocus,
            });
          pendingFocus = undefined;
        });
      pendingFocus = focus;
    },
    resize: (height) => post({ type: 'hb-workbench:size', version: 1, height }),
    playbackChanged: () => {
      if (!acting && replaying()) postState();
    },
    dispose: () => {
      window.removeEventListener('message', onMessage);
      unsubscribe();
      parentOrigin = null;
    },
  };
}
