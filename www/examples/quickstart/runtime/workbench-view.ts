import { isGuidedLesson } from './workbench-guided-lessons';
import type { SourceFocus } from './workbench-source-focus';
import {
  createWorkbenchResults,
  type LessonWorkspace,
} from './workbench-results';
import { createWorkbenchTabs } from './workbench-tabs';
import { workbenchLocalInspection } from './workbench-local-inspection';
import { workbenchJavaScriptInspection } from './workbench-javascript-inspection';
import { workbenchJavaScriptScripts } from './workbench-javascript';
import { workbenchUiInspection } from './workbench-ui-inspection';
import { getWorkbenchUiPrompts } from './workbench-ui-kits';
import { workbenchScriptedPrompt } from './workbench-lesson-prompts';
import { workbenchAuthoringInspection } from './workbench-authoring-view';
import { workbenchAuthoringPrompts } from './workbench-authoring';
import { workbenchAgentPrompts } from './workbench-agent';
import { workbenchServerInspection } from './workbench-server-view';
import {
  canSaveWorkbenchHistory,
  isWorkbenchHistoryBusy,
  workbenchHistoryPrompts,
} from './workbench-history';
import {
  renderWorkbenchCode,
  renderWorkbenchFreshJson,
  workbenchCodeLanguage,
} from './workbench-highlight';
import {
  type WorkbenchFresh,
  workbenchFreshAt,
  workbenchResolvedProps,
  workbenchSettleAt,
} from './workbench-fresh';
import { markWorkbenchFresh } from './workbench-fresh-mark';
import {
  isWorkbenchWorkflowProgress,
  workbenchWorkflowPrompts,
} from './workbench-workflows';
import { readWorkflowForm } from './workbench-workflow-form';
import {
  workbenchBrowserInstructions,
  workbenchOnboardingPrompts,
} from './workbench-onboarding';
import { s } from '@hashbrownai/core';
import {
  getWorkbenchPlanSchema,
  workbenchDecisionPlan,
  workbenchDecisionPrompts,
} from './workbench';
import {
  createWorkbenchLayoutStore,
  workbenchExpandSection,
  workbenchLayout,
  type WorkbenchLayoutStore,
} from './workbench-layout';
import {
  getWorkbenchLesson,
  isWorkbenchLoopbackLesson,
  requiresLocalWorkbenchServer,
  type WorkbenchLesson,
  workbenchLessonGroups,
  type WorkbenchLessonId,
  workbenchLessons,
} from './workbench-lessons';
import { createWorkbenchMoreMenu } from './workbench-more-menu';
import {
  workbenchInspectorTabs,
  workbenchTabLayout,
} from './workbench-tab-rule';
import { workbenchIcon, type WorkbenchIconName } from './workbench-icons';
import {
  adjacentTurnIndex,
  formatPlaybackSeconds,
  nextPlaybackSpeed,
  workbenchFlagAnchor,
  workbenchSegmentFill,
  workbenchShortcut,
  workbenchTickPercent,
  workbenchTurnSegments,
} from './workbench-player';
import {
  renderWorkbenchSidebar,
  workbenchSidebarScrollDelta,
} from './workbench-sidebar';
import {
  getWorkbenchEmbedMode,
  type WorkbenchEmbedMode,
} from './workbench-embed';
import { attachWorkbenchMessages } from './workbench-messages';
import {
  createWorkbenchCapture,
  type WorkbenchCapture,
} from './workbench-capture';
import { createWorkbenchSplit } from './workbench-split';
import { attachWorkbenchScrub } from './workbench-scrub';
import {
  createInspectorModeMemory,
  defaultInspectorMode,
  workbenchInspectorModes,
  workbenchStateTree,
} from './workbench-inspector-modes';
import { createWorkbenchRequestsView } from './workbench-requests-view';
import {
  workbenchDemoDenial,
  workbenchDemoRecovery,
} from './workbench-requests';
import { createWorkbenchSegmented } from './workbench-segmented';
import { createWorkbenchTree } from './workbench-tree';
import { workbenchRecipePrompts } from './workbench-recipes';
import {
  workbenchRecipeEventLabel,
  workbenchRecipeInspection,
} from './workbench-recipe-view';
import {
  withWorkbenchMilestoneIds,
  workbenchMilestones,
} from './workbench-timeline';
import {
  isWorkbenchPlan,
  sameWorkbenchPlan,
  type WorkbenchFrame,
  type WorkbenchSnapshot,
  type WorkbenchStore,
} from './workbench';

/** The application revision and user turn that produced a proposal. */
export interface ProposalOrigin {
  readonly turn: number;
  readonly revision: number;
}
/** Props supplied to the trusted SummaryCard. */
export interface SummaryProps {
  readonly title: string;
  readonly steps: readonly string[];
}
/** The canonical prompts for the two-turn example. */
export const workbenchPrompts = [
  'Turn this idea into a two-step plan: show how a model renders trusted UI.',
  'Make the second step shorter.',
] as const;
/** Associates each assistant message with its preceding application-owned user origin. */
export function messageOrigins(
  messages: readonly { readonly id?: string; readonly role: string }[],
  users: Readonly<Record<string, ProposalOrigin>>,
): Readonly<Partial<Record<string, ProposalOrigin>>> {
  let origin: ProposalOrigin = { turn: -1, revision: -1 };
  return Object.fromEntries(
    messages.flatMap((message) => {
      if (message.role === 'user')
        origin = users[message.id ?? ''] ?? { turn: -1, revision: -1 };
      return message.role === 'assistant' && message.id
        ? [[message.id, origin]]
        : [];
    }),
  );
}
/** Reads healthy resource messages and preserves the last safe history after a resource error. */
export function readWorkbenchMessages<T>(
  error: unknown,
  read: () => T,
  previous: T,
): T {
  return error ? previous : read();
}

/** Gates a proposal against live state as well as the immutable message origin. */
export function canAcceptSummary(
  snapshot: Pick<
    WorkbenchSnapshot,
    'cursor' | 'turn' | 'status' | 'application'
  >,
  origin: ProposalOrigin,
  props: SummaryProps,
  used: boolean,
): boolean {
  return (
    !used &&
    snapshot.cursor === null &&
    snapshot.status === 'complete' &&
    snapshot.turn === origin.turn &&
    snapshot.application.revision === origin.revision &&
    isWorkbenchPlan(props) &&
    !sameWorkbenchPlan(props, snapshot.application.plan)
  );
}
/** Cancels a loading capture and stops the SDK only while it has active work. */
export function stopWorkbench(
  store: WorkbenchStore,
  runtime: {
    readonly isLoading: boolean;
    readonly isSending?: boolean;
    readonly isReceiving?: boolean;
    readonly isGenerating?: boolean;
    readonly isResuming?: boolean;
    readonly stop: () => void;
  },
): void {
  if (store.getSnapshot().status === 'loading') store.settle('cancelled');
  if (
    runtime.isLoading ||
    runtime.isSending ||
    runtime.isReceiving ||
    runtime.isGenerating ||
    runtime.isResuming
  )
    runtime.stop();
}

/** Uses recorded timing, limiting long pauses for an inspectable demonstration. */
export function playbackDelay(
  previous: number,
  next: number,
  speed: number,
): number {
  return Math.max(40, Math.min(1200, (next - previous) / speed));
}
/** Framework-owned commands invoked only from live user actions. */
export interface WorkbenchCommands {
  readonly framework: string;
  /** Lets a framework render captured chat in the live mount during read-only replay. */
  readonly managedChat?: boolean;
  readonly lesson?: {
    readonly id: string;
    readonly title: string;
    readonly format: WorkbenchLesson['format'];
    readonly protocol?: WorkbenchLesson['protocol'];
    readonly host?: WorkbenchLesson['host'];
    readonly inspector: string;
    /** The configured endpoint, shown for requests that carry no URL. */
    readonly endpoint?: string;
  };
  readonly setDebugDenied?: (denied: boolean) => void;
  readonly send: (content: string) => void;
  readonly stop: () => void;
  readonly reset: () => void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
function button(text: string, action: () => void): HTMLButtonElement {
  const node = element('button', text);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function iconButton(
  label: string,
  icon: WorkbenchIconName,
  action: () => void,
): HTMLButtonElement {
  const node = button('', action);
  node.setAttribute('aria-label', label);
  node.title = label;
  node.append(workbenchIcon(icon));
  return node;
}
/**
 * Rebuilds `container` and, when focus was on one of its keyed children,
 * moves focus to the rebuilt child with the same key.
 */
function rebuildKeepingFocus(
  container: HTMLElement,
  key: string,
  rebuild: () => void,
): void {
  const active = container.ownerDocument.activeElement;
  const restore =
    active instanceof HTMLElement && container.contains(active)
      ? active.closest<HTMLElement>(`[${key}]`)?.getAttribute(key)
      : null;
  rebuild();
  if (restore == null) return;
  [...container.querySelectorAll<HTMLElement>(`[${key}]`)]
    .find((node) => node.getAttribute(key) === restore)
    ?.focus();
}
function playbackSpeedLabel(speed: number): string {
  return speed === 0.5 ? '½×' : `${speed}×`;
}
function pre(value: unknown, tab: string): HTMLPreElement {
  const source =
    typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const language =
    source === undefined ? 'text' : workbenchCodeLanguage(value, tab);
  const block = document.createElement('pre');
  block.dataset.language = language;
  block.append(
    renderWorkbenchCode(source ?? 'Waiting for captured data', language),
  );
  return block;
}

function workbenchStateMoment(
  frame: WorkbenchSnapshot['events'][number] | null | undefined,
  snapshot: WorkbenchSnapshot,
  format?: WorkbenchLesson['format'],
) {
  return {
    turn: frame?.turn ?? snapshot.turn,
    status: frame?.status ?? snapshot.status,
    event: frame ? workbenchEventLabel(frame, format) : 'Ready',
    source: frame?.source ?? 'Application',
  };
}

/**
 * Builds the State tree value for a frame: its application state (or the
 * snapshot's when the frame has none) with the selected moment under `moment`.
 * The current and previous frames use it, so the highlight diff compares like
 * with like.
 *
 * @param frame - The frame to show, or none before the first event.
 * @param snapshot - The snapshot supplying fallbacks.
 * @param format - The lesson format, which names the moment's event.
 * @returns The State tree value.
 */
export function workbenchStateTreeValue(
  frame: WorkbenchSnapshot['events'][number] | null | undefined,
  snapshot: WorkbenchSnapshot,
  format?: WorkbenchLesson['format'],
): Record<string, unknown> {
  return workbenchStateTree(
    frame?.application ?? snapshot.application,
    workbenchStateMoment(frame, snapshot, format),
  );
}

/** Names the captured teaching moment without hiding its original payload in Raw. */
export function workbenchEventLabel(
  event: WorkbenchSnapshot['events'][number],
  format?: WorkbenchLesson['format'],
): string {
  const recipeLabel = workbenchRecipeEventLabel(event);
  if (recipeLabel) return recipeLabel;
  if (event.kind === 'response')
    return `HTTP ${event.payload && typeof event.payload === 'object' && 'status' in event.payload ? event.payload.status : 'response'}`;
  if (
    event.kind === 'event' &&
    event.payload &&
    typeof event.payload === 'object' &&
    'name' in event.payload &&
    event.payload.name === 'workbench.request-transformation'
  )
    return 'Request transformed';
  if (
    event.kind === 'event' &&
    event.payload &&
    typeof event.payload === 'object' &&
    'kind' in event.payload &&
    event.payload.kind === 'hashbrown.decision'
  )
    return 'Decision response';
  if (
    event.kind === 'event' &&
    event.payload &&
    typeof event.payload === 'object' &&
    'type' in event.payload
  ) {
    const names: Record<string, string> = {
      RUN_STARTED: 'Run started',
      STATE_SNAPSHOT: 'Shared state snapshot',
      STATE_DELTA: 'Shared state patch',
      ACTIVITY_SNAPSHOT: 'Activity started',
      ACTIVITY_DELTA: 'Activity updated',
      RUN_FINISHED: 'Run finished',
      RUN_ERROR: 'Run failed',
      TOOL_CALL_START: 'Call tool',
      TOOL_CALL_ARGS: 'Tool arguments',
      TOOL_CALL_END: 'Tool ready',
      TEXT_MESSAGE_START:
        format === 'text' || format === 'workflow' || format === 'history'
          ? 'Text start'
          : 'JSON start',
      TEXT_MESSAGE_CONTENT:
        format === 'text' || format === 'workflow' || format === 'history'
          ? 'Text chunk'
          : 'JSON chunk',
      TEXT_MESSAGE_END:
        format === 'text' || format === 'workflow' || format === 'history'
          ? 'Text end'
          : 'JSON end',
      DECISION_RESPONSE: 'Decision response',
    };
    return names[String(event.payload.type)] ?? String(event.payload.type);
  }
  return (
    {
      production: 'Application recovery observation',
      event: 'Stream event',
      user: 'Prompt',
      request: 'Request',
      tool: 'Tool result',
      kit: 'Kit configured',
      javascript: 'QuickJS observed',
      'local-model': 'Local model preparation',
      parsed: 'Resolved props',
      accept: 'Plan accepted',
      complete: 'Complete',
      error: 'Error',
      cancel: 'Cancelled',
      source: 'Source',
      response: 'HTTP response',
      decision: 'Decision',
      choose: 'Suggestion applied',
      dismiss: 'Suggestion dismissed',
      workflow: 'SDK workflow observed',
      form: 'Application form draft',
      pause: 'Paused for decisions',
      resume: 'Resume requested',
      history: 'SDK history observed',
      'history-app': `Text ${event.history?.app.action ?? 'action'}`,
    }[event.kind] ?? event.kind
  );
}

/** The page hook recorders call to save the visible workbench's capture. */
interface WorkbenchCaptureGlobal {
  hashbrownWorkbench?: {
    readonly capture: (recordedAt: string) => WorkbenchCapture;
  };
}
// Retained conversations mount several shells; the visible one is captured.
const captureSources: {
  readonly root: HTMLElement;
  readonly capture: (recordedAt: string) => WorkbenchCapture;
}[] = [];
function exposeWorkbenchCapture() {
  const host = globalThis as WorkbenchCaptureGlobal;
  if (!captureSources.length) {
    delete host.hashbrownWorkbench;
    return;
  }
  host.hashbrownWorkbench = {
    capture: (recordedAt) =>
      (
        [...captureSources]
          .reverse()
          .find((source) => !source.root.closest('[hidden]')) ??
        captureSources[captureSources.length - 1]
      ).capture(recordedAt),
  };
}

/** Navigation shared by retained, independent framework conversation instances. */
export interface WorkbenchNavigation {
  readonly workspace?: LessonWorkspace;
  readonly activeId?: string;
  readonly currentId: string;
  readonly conversations: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly select: (id: string) => void;
  readonly create: () => void;
}

/** Optional collaborators for {@link mountWorkbench}. */
export interface WorkbenchMountOptions {
  /** Mount the full raw event workspace for diagnostics and fixture recording. */
  readonly debug?: boolean;
  /** The layout preference store; defaults to the shared `workbenchLayout`. */
  readonly layout?: WorkbenchLayoutStore;
  /** The installed UI owns its composer; omit the shell composer. */
  readonly externalComposer?: boolean;
  /** Render captured assistant messages as plain text in replay. */
  readonly plainTextReplay?: boolean;
  /** An explicit set of inspector tabs for an externally owned runtime. */
  readonly inspectorTabs?: readonly string[];
  /** Projects actual runtime observations into the selected inspector. */
  readonly inspection?: (
    tab: string,
    snapshot: WorkbenchSnapshot,
  ) =>
    | {
        readonly heading: string;
        readonly value: unknown;
        readonly detailHeading: string;
        readonly detail: unknown;
      }
    | undefined;
  /** Omits the new-conversation action when no reset adapter is installed. */
  readonly disableNewConversation?: boolean;
  /** Names the only hosted topic when this is an isolated consumer shell. */
  readonly fixedSidebarTopic?: string;
  /**
   * Embedded in a docs page: no sidebar, no new conversation, and the layout
   * is read but never saved. Defaults to the page's `?embed=` value.
   */
  readonly embed?: WorkbenchEmbedMode;
}

/**
 * Mounts a shared accessible shell, leaving live rendering entirely to the framework.
 *
 * @param host - The element the shell is appended to.
 * @param store - The workbench capture store.
 * @param commands - Framework-owned live commands.
 * @param options - Optional collaborators such as the layout store.
 */
export function mountWorkbench(
  host: HTMLElement,
  store: WorkbenchStore,
  commands: WorkbenchCommands,
  options: WorkbenchMountOptions = {},
): {
  readonly live: HTMLElement;
  readonly dispose: () => void;
  readonly pause: () => void;
  readonly navigation: (value: WorkbenchNavigation) => void;
} {
  const instanceId = crypto.randomUUID();
  const embed =
    options.embed === undefined
      ? getWorkbenchEmbedMode(globalThis.location?.search ?? '')
      : options.embed;
  const sharedLayout = options.layout ?? workbenchLayout;
  // Embedded mounts start from the saved layout but keep changes in memory.
  const layoutStore: WorkbenchLayoutStore = embed
    ? createWorkbenchLayoutStore()
    : sharedLayout;
  if (embed) layoutStore.set(sharedLayout.get(), { persist: false });
  const scripted = commands.lesson?.protocol === 'scripted';
  const localOnly =
    !!commands.lesson &&
    requiresLocalWorkbenchServer(commands.lesson, window.location.hostname);
  const debugging = commands.lesson?.id === 'debugging';
  let debugDenied = debugging;
  const recipePrompts =
    commands.lesson && Object.hasOwn(workbenchRecipePrompts, commands.lesson.id)
      ? workbenchRecipePrompts[
          commands.lesson.id as keyof typeof workbenchRecipePrompts
        ]
      : undefined;
  const onboardingPrompts =
    commands.lesson &&
    Object.hasOwn(workbenchOnboardingPrompts, commands.lesson.id)
      ? workbenchOnboardingPrompts[
          commands.lesson.id as keyof typeof workbenchOnboardingPrompts
        ]
      : undefined;
  const uiPrompts =
    commands.lesson?.id === 'ui-kits' || commands.lesson?.id === 'ui-chatbot'
      ? getWorkbenchUiPrompts(commands.lesson.id)
      : undefined;
  const prompts =
    (scripted ? [workbenchScriptedPrompt(commands.lesson.id)] : undefined) ??
    (commands.lesson?.id === 'local-models'
      ? [
          'Create a two-step plan to outline and record a trusted UI demo.',
          'Keep the first step and make the second step shorter.',
        ]
      : undefined) ??
    (commands.lesson?.id === 'javascript-runtime'
      ? [workbenchJavaScriptScripts[0].code, workbenchJavaScriptScripts[1].code]
      : undefined) ??
    uiPrompts ??
    onboardingPrompts ??
    recipePrompts ??
    (commands.lesson?.id === 'agent-decisions'
      ? workbenchAgentPrompts
      : ['json-parser', 'natural-forms'].includes(commands.lesson?.id ?? '')
        ? workbenchAuthoringPrompts
        : commands.lesson?.format === 'history'
          ? workbenchHistoryPrompts
          : commands.lesson?.format === 'workflow'
            ? workbenchWorkflowPrompts
            : commands.lesson?.format === 'decision'
              ? workbenchDecisionPrompts
              : workbenchPrompts);
  let navigation: WorkbenchNavigation | undefined;
  const root = element('main', '', 'wb');
  if (embed) {
    root.classList.add('wb-embed');
    root.dataset.embed = embed;
  }
  const header = element('header', '', 'wb-header');
  header.append(
    element('strong', 'Hashbrown'),
    element('span', commands.framework, 'wb-muted'),
  );
  const provenance = element(
    'span',
    'Awaiting source',
    'wb-muted wb-visually-hidden',
  );
  provenance.dataset.source = '';
  header.append(provenance);
  if (embed) header.classList.add('wb-visually-hidden');
  const layout = element('div', '', 'wb-layout');
  const nav = element('nav', '', 'wb-nav');
  nav.setAttribute('aria-label', 'Examples and conversations');
  let sidebarKey: string | undefined;
  // View state only: the lesson overlay is never saved.
  let overlayOpen = false;
  // At 800px and under the sidebar is a strip, not a rail: no overlay there.
  const stackedQuery = embed
    ? undefined
    : globalThis.matchMedia?.('(max-width: 800px)');
  function renderLayout() {
    const current = layoutStore.get();
    layout.style.setProperty('--wb-chat', `${current.split}fr`);
    layout.style.setProperty('--wb-inspector', `${100 - current.split}fr`);
    const key = JSON.stringify([
      current.rail,
      current.collapsed,
      overlayOpen,
      !!stackedQuery?.matches,
    ]);
    if (key !== sidebarKey) renderNavigation();
  }
  function railToggle() {
    return nav.querySelector<HTMLElement>('.wb-nav-top .wb-rail-toggle');
  }
  function openOverlay() {
    if (embed || overlayOpen || !layoutStore.get().rail) return;
    if (stackedQuery?.matches) return;
    overlayOpen = true;
    renderNavigation();
    const target =
      nav.querySelector<HTMLElement>('.wb-nav-overlay [aria-current="page"]') ??
      nav.querySelector<HTMLElement>('.wb-nav-overlay [data-nav-key="pin"]');
    target?.focus();
  }
  function closeOverlay(returnFocus: boolean) {
    if (!overlayOpen) return;
    overlayOpen = false;
    renderNavigation();
    if (returnFocus) railToggle()?.focus();
  }
  // An outside click dismisses the overlay (Escape is handled in onShortcut).
  function onOverlayClick(event: MouseEvent) {
    if (!overlayOpen) return;
    // The path is fixed at dispatch, so a control re-rendered by this click still counts as inside.
    if (event.composedPath().includes(nav)) return;
    const active = document.activeElement;
    closeOverlay(!active || active === document.body);
  }
  document.addEventListener('click', onOverlayClick);
  // Tabbing out of the overlay dismisses it; focus goes where the reader tabbed.
  function onNavFocusOut(event: FocusEvent) {
    const next = event.relatedTarget;
    if (overlayOpen && next instanceof Node && !nav.contains(next))
      closeOverlay(false);
  }
  nav.addEventListener('focusout', onNavFocusOut);
  stackedQuery?.addEventListener?.('change', renderLayout);
  function renderNavigation() {
    if (embed) return;
    const current = layoutStore.get();
    if (!current.rail || stackedQuery?.matches) overlayOpen = false;
    sidebarKey = JSON.stringify([
      current.rail,
      current.collapsed,
      overlayOpen,
      !!stackedQuery?.matches,
    ]);
    root.classList.toggle('wb-rail', current.rail);
    root.classList.toggle('wb-overlay-open', overlayOpen);
    renderWorkbenchSidebar(nav, {
      framework: commands.framework,
      fixedTopic: options.fixedSidebarTopic,
      hideCreate: options.disableNewConversation || localOnly,
      currentLesson: (commands.lesson?.id ??
        'generative-ui') as WorkbenchLessonId,
      conversations: navigation?.conversations ?? [
        { id: 'default', label: 'Two-step plan' },
      ],
      currentConversation: navigation?.currentId ?? 'default',
      layout: current,
      idPrefix: instanceId,
      onSelect: (id) => {
        pause();
        if (navigation) navigation.select(id);
        else store.live();
      },
      onCreate: () => {
        pause();
        if (navigation) navigation.create();
        else {
          commands.reset();
          store.clear();
          prompt.value = prompts[0];
        }
      },
      stacked: !!stackedQuery?.matches,
      overlayOpen,
      onOpenOverlay: openOverlay,
      onCloseOverlay: () => closeOverlay(true),
      onPin: () => {
        overlayOpen = false;
        layoutStore.set({ rail: false });
      },
      onToggleRail: () => layoutStore.set({ rail: !layoutStore.get().rail }),
      onToggleSection: (section) => {
        const { collapsed } = layoutStore.get();
        layoutStore.set({
          collapsed: collapsed.includes(section)
            ? collapsed.filter((item) => item !== section)
            : [...collapsed, section],
        });
      },
    });
    // Refreshing a group can reset its scroll position; reveal the lesson without moving focus.
    const selected = nav.querySelector<HTMLElement>('[aria-current="page"]');
    const focused = nav.ownerDocument.activeElement;
    if (selected)
      nav.scrollTop += workbenchSidebarScrollDelta(
        nav.getBoundingClientRect(),
        selected.getBoundingClientRect(),
        focused && nav.contains(focused)
          ? focused.getBoundingClientRect()
          : undefined,
      );
  }
  const chat = element('section', '', 'wb-chat wb-panel');
  chat.setAttribute('aria-label', 'Conversation');
  const chatHeader = element('div', '', 'wb-panel-head');
  if (embed) chatHeader.classList.add('wb-visually-hidden');
  const status = element('span', 'Ready', 'wb-muted wb-visually-hidden');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  chatHeader.append(
    element('h1', commands.lesson?.title ?? 'Conversation workbench'),
    status,
  );
  const live = element('div', '', 'wb-feed');
  let following = true;
  live.onscroll = () => {
    following = live.scrollHeight - live.scrollTop - live.clientHeight < 32;
  };
  live.dataset.live = '';
  const replay = element('div', '', 'wb-feed');
  replay.dataset.replay = '';
  replay.hidden = true;
  const form = element('form', '', 'wb-composer');
  const label = element(
    'label',
    scripted ? 'Scripted prompt' : 'Your message',
    'wb-visually-hidden',
  );
  label.htmlFor = `${instanceId}-prompt`;
  const prompt = element('textarea');
  prompt.id = `${instanceId}-prompt`;
  prompt.value = prompts[0];
  prompt.readOnly = scripted;
  prompt.rows = 2;
  prompt.placeholder = 'Ask a follow-up';
  const actions = element('div', '', 'wb-actions');
  const send = element('button', scripted ? 'Run' : 'Send', 'wb-primary');
  send.type = 'submit';
  send.dataset.send = '';
  const stop = button('Stop', commands.stop);
  const first = button('First prompt', () => {
    prompt.value = prompts[0];
    prompt.focus();
  });
  const followup = button('Follow-up', () => {
    prompt.value = prompts[1];
    prompt.focus();
  });
  first.classList.add('wb-quiet');
  followup.classList.add('wb-quiet');
  if (!scripted) actions.append(first, followup);
  actions.append(send, stop);
  const scenario = element(
    'p',
    scripted ? prompts[0] : '',
    'wb-scenario-prompt',
  );
  if (scripted) form.append(scenario);
  form.append(label, prompt, actions);
  if (commands.lesson?.id === 'javascript-runtime') {
    label.hidden =
      prompt.hidden =
      first.hidden =
      followup.hidden =
      send.hidden =
        true;
    form.classList.add('wb-runtime-bar');
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    const snapshot = store.getSnapshot();
    // A read-only replay never reaches the model, whatever the form shows.
    if (
      localOnly ||
      snapshot.readOnly ||
      snapshot.cursor !== null ||
      snapshot.status === 'loading' ||
      snapshot.frame?.localModel?.state === 'preparing' ||
      !prompt.value.trim()
    )
      return;
    following = true;
    commands.send(scripted ? prompts[0] : prompt.value.trim());
    if (!scripted) prompt.value = '';
  };
  const debugControls = element('div', '', 'wb-debug-controls');
  const denyCheckbox = element('input');
  denyCheckbox.type = 'checkbox';
  denyCheckbox.checked = debugDenied;
  denyCheckbox.setAttribute('aria-label', 'Demo denial');
  denyCheckbox.onchange = () => {
    debugDenied = denyCheckbox.checked;
    commands.setDebugDenied?.(debugDenied);
  };
  const scenarioLabel = element('label', 'Deny requests for this demo');
  scenarioLabel.prepend(denyCheckbox);
  debugControls.append(
    scenarioLabel,
    element(
      'p',
      'Intentional local HTTP 403 before provider work. This is a demo switch, not authentication.',
      'wb-muted',
    ),
  );
  chat.append(
    chatHeader,
    ...(debugging ? [debugControls] : []),
    live,
    replay,
    ...(options.externalComposer ? [] : [form]),
  );
  const inspector = element('section', '', 'wb-panel wb-inspector');
  inspector.setAttribute('aria-label', 'Inspector');
  const tabsRow = element('div', '', 'wb-tabs-row');
  const tabs = element('div', '', 'wb-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Inspector views');
  // One tab panel holds either the single mode panel or the Requests view.
  const tabPanel = element('div', '', 'wb-tabpanel');
  tabPanel.id = `${instanceId}-inspection`;
  tabPanel.setAttribute('role', 'tabpanel');
  const pair = element('div', '', 'wb-mode-panel');
  tabPanel.append(pair);
  const requestsView = createWorkbenchRequestsView({
    instanceId,
    seek: (index) => {
      pause();
      store.seek(index);
    },
  });
  /** The Requests tab's failure alert, while the selected moment failed. */
  let requestsIssue: HTMLElement | undefined;
  const captured = element('section', '', 'wb-section');
  captured.dataset.captured = '';
  const capturedHeading = element('h3', '', 'wb-visually-hidden');
  const modeMemory = createInspectorModeMemory();
  // Long-lived so branches the reader opened or closed survive re-renders and scrubbing.
  const stateTree = createWorkbenchTree({ label: 'Application state' });
  const modeControl = createWorkbenchSegmented({
    label: 'Inspector view',
    onChange: (id) => {
      modeMemory.set(tab, id);
      render();
    },
  });
  const inspection = element('div', '', 'wb-inspection');
  captured.append(capturedHeading, inspection);
  pair.append(captured);
  const localScript =
    commands.lesson?.id === 'custom-schema' ||
    commands.lesson?.id === 'schema-interop' ||
    commands.lesson?.id === 'expose-markdown';
  let tab = localScript ? 'State' : (commands.lesson?.inspector ?? 'JSON');
  if (localScript) modeMemory.set('State', 'raw');
  // A consumer-supplied list bypasses the rule: those tabs show with no More menu.
  const allTabs =
    options.inspectorTabs ??
    (localScript ? ['State'] : workbenchInspectorTabs(commands.lesson));
  /** The tab the reader chose from More; it joins the bar until another replaces it. */
  let promoted: string | undefined;
  const tabLayout = (): { bar: readonly string[]; more: readonly string[] } => {
    if (options.inspectorTabs || !commands.lesson)
      return { bar: allTabs, more: [] };
    const base = workbenchTabLayout(commands.lesson, allTabs);
    return promoted !== undefined && base.more.includes(promoted)
      ? {
          bar: [...base.bar, promoted],
          more: base.more.filter((name) => name !== promoted),
        }
      : base;
  };
  let tabButtons: readonly HTMLButtonElement[] = [];
  const moreMenu = createWorkbenchMoreMenu({
    idPrefix: instanceId,
    onSelect: (name) => {
      promoted = name;
      tab = name;
      render();
      tabButtons.find((item) => item.textContent === name)?.focus();
    },
  });
  const syncTabs = (): void => {
    const { bar, more } = tabLayout();
    if (
      tabButtons.length !== bar.length ||
      tabButtons.some((item, index) => item.textContent !== bar[index])
    ) {
      tabButtons = bar.map((name) => {
        const item = button(name, () => {
          tab = name;
          render();
        });
        item.id = `${instanceId}-tab-${name.toLowerCase()}`;
        item.setAttribute('role', 'tab');
        item.setAttribute('aria-controls', tabPanel.id);
        return item;
      });
      tabs.replaceChildren(...tabButtons);
    }
    moreMenu.sync(more);
  };
  syncTabs();
  const inspectorTabs = createWorkbenchTabs(tabs, tabPanel);
  tabsRow.append(tabs, moreMenu.element, modeControl.element);
  inspector.append(tabsRow, tabPanel);
  const footer = element('section', '', 'wb-playback');
  footer.setAttribute('aria-label', 'Captured timeline');
  let rawEvents = false;
  let playing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let speed = 1;
  // Commit of the capture loaded into an embedded replay.
  let recordedCommit: string | null = null;
  // Tells an embedding docs page that playback started or stopped.
  let focusChanged: ((focus: SourceFocus) => void) | undefined;
  let playbackChanged: () => void = () => undefined;
  const startPlayback = () => {
    if (playing || !store.getSnapshot().events.length) return;
    playing = true;
    if (
      store.getSnapshot().cursor === null ||
      store.getSnapshot().cursor === store.getSnapshot().events.length - 1
    )
      store.seek(0);
    playbackChanged();
    schedule();
    render();
  };
  const play = iconButton('Play', 'play', () =>
    playing ? pause() : startPlayback(),
  );
  play.classList.add('wb-play');
  const returnLive = button('', () => {
    pause();
    store.live();
  });
  returnLive.className = 'wb-live';
  returnLive.setAttribute('aria-label', 'Return to live');
  returnLive.title = 'Return to live';
  const liveLabel = document.createTextNode('LIVE');
  returnLive.append(element('span', '', 'wb-live-dot'), liveLabel);
  const speedValue = element(
    'span',
    playbackSpeedLabel(speed),
    'wb-speed-value',
  );
  const speedButton = button('', () => {
    speed = nextPlaybackSpeed(speed);
    speedValue.textContent = playbackSpeedLabel(speed);
    if (playing) schedule();
  });
  speedButton.className = 'wb-speed';
  speedButton.append(
    element('span', 'Playback speed ', 'wb-visually-hidden'),
    speedValue,
  );
  const seek = element('input');
  seek.type = 'range';
  seek.min = '0';
  seek.setAttribute('aria-label', 'Seek captured event');
  seek.oninput = () => {
    pause();
    store.seek(Number(seek.value));
  };
  const timing = element('span', 'No captured events', 'wb-time wb-mono');
  const segments = element('div', '', 'wb-segments');
  const events = element('div', '', 'wb-events');
  const flag = element('span', '', 'wb-flag wb-on-hover');
  flag.setAttribute('aria-hidden', 'true');
  const previous = iconButton('Previous event', 'previous-event', () => {
    pause();
    const snapshot = store.getSnapshot();
    store.seek(
      Math.max(0, (snapshot.cursor ?? snapshot.events.length - 1) - 1),
    );
  });
  const next = iconButton('Next event', 'next-event', () => {
    pause();
    const snapshot = store.getSnapshot();
    store.seek(
      Math.min(
        snapshot.events.length - 1,
        (snapshot.cursor ?? snapshot.events.length - 1) + 1,
      ),
    );
  });
  const jumpTurn = (direction: -1 | 1) => () => {
    pause();
    const snapshot = store.getSnapshot();
    const index = adjacentTurnIndex(
      snapshot.events,
      snapshot.cursor,
      direction,
    );
    if (index !== null) store.seek(index);
  };
  const previousTurn = iconButton(
    'Previous turn',
    'previous-turn',
    jumpTurn(-1),
  );
  const nextTurn = iconButton('Next turn', 'next-turn', jumpTurn(1));
  const rawToggle = iconButton('Raw events', 'raw-events', () => {
    rawEvents = !rawEvents;
    render();
  });
  rawToggle.setAttribute('aria-pressed', 'false');
  const transport = element('div', '', 'wb-transport');
  transport.append(previousTurn, previous, play, next, nextTurn);
  const scrubber = element('div', '', 'wb-scrubber');
  scrubber.append(segments, seek, events, flag);
  const detachScrub = attachWorkbenchScrub({
    track: scrubber,
    tickSelector: '.wb-events button',
    isDisabled: () => {
      const snapshot = store.getSnapshot();
      return snapshot.status === 'loading' || !snapshot.events.length;
    },
    indexAt: (fraction) => {
      const total = store.getSnapshot().events.length;
      return total ? Math.round(fraction * (total - 1)) : null;
    },
    onScrub: (index) => {
      pause();
      store.seek(index);
      // The range is pointer-transparent; keep keyboard follow-up on it.
      seek.focus({ preventScroll: true });
    },
  });
  const player = element('div', '', 'wb-player');
  player.append(
    transport,
    scrubber,
    timing,
    speedButton,
    rawToggle,
    returnLive,
  );
  footer.append(player);
  const resultLesson = commands.lesson?.id;
  const mode = new URLSearchParams(globalThis.location?.search).get('mode');
  const results =
    isGuidedLesson(resultLesson) && !options.debug && mode !== 'debug'
      ? createWorkbenchResults({
          lesson: resultLesson,
          framework: commands.framework,
          store,
          embedded: !!embed,
          composer: form,
          events: inspector,
          revealEvents: () => {
            const { frame, events, cursor } = store.getSnapshot();
            const hasRequest = events.some(
              (item, index) =>
                index <= (cursor ?? events.length - 1) &&
                item.turn === frame?.turn &&
                item.kind === 'request',
            );
            if (localScript || (!hasRequest && tab === 'Requests')) {
              tab = 'State';
              modeMemory.set(tab, 'raw');
            } else if (
              hasRequest &&
              (tab === 'Requests' ||
                frame?.kind === 'request' ||
                frame?.kind === 'tool' ||
                frame?.kind === 'event')
            ) {
              tab = 'Requests';
            }
            render();
            if (tab === 'Requests') requestsView.revealAtCursor();
          },
          player: footer,
          startLive: () => {
            const id =
              navigation?.workspace?.liveId ?? navigation?.conversations[1]?.id;
            if (id) navigation?.select(id);
            else navigation?.create();
          },
          example: () => navigation?.select('1'),
          pausePlayback: pause,
          playbackChanged: () => playbackChanged(),
          focusChanged: (focus) => focusChanged?.(focus),
          sourceClosed: () => messages?.sourceClosed(),
        })
      : null;
  const shortcutTargets = {
    'toggle-play': play,
    'previous-event': previous,
    'next-event': next,
    'previous-turn': previousTurn,
    'next-turn': nextTurn,
    live: returnLive,
  } as const;
  function onShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || !root.isConnected) return;
    if (root.closest('[hidden]')) return;
    if (event.key === 'Escape' && overlayOpen) {
      event.preventDefault();
      closeOverlay(true);
      return;
    }
    const shortcut = workbenchShortcut(event, event.target);
    if (!shortcut) return;
    if (shortcut === 'toggle-sidebar') {
      if (embed) return;
      event.preventDefault();
      if (stackedQuery?.matches) return;
      if (layoutStore.get().rail) {
        if (overlayOpen) closeOverlay(true);
        else openOverlay();
      } else layoutStore.set({ rail: true });
      return;
    }
    // A replay embed has no live run to return to.
    if (shortcut === 'live' && embed === 'replay') return;
    if (results && !results.eventsVisible() && shortcut !== 'live') {
      event.preventDefault();
      results.shortcut(shortcut);
      return;
    }
    if (results && store.getSnapshot().readOnly) return;
    const target = shortcutTargets[shortcut];
    if (target.disabled) return;
    event.preventDefault();
    target.click();
  }
  document.addEventListener('keydown', onShortcut);
  const split = createWorkbenchSplit({ chat, inspector, layout: layoutStore });
  if (!embed) layout.append(nav);
  if (results) {
    root.classList.add('wb-guided');
    if (!embed) header.children[1].replaceWith(results.sdkSwitch);
    chat.hidden = split.element.hidden = true;
    layout.append(chat, split.element, results.panel);
    // Keep the switch anchored below the composer when focus reveals actions.
    if (debugging && embed !== 'replay') form.append(debugControls);
    results.output.append(live, replay);
    if (resultLesson === 'local-models') {
      const prep = element('div', '', 'wb-prepare-model');
      results.output.prepend(prep);
    }
    root.append(header, layout);
    prompt.rows = 1;
    prompt.maxLength = 2000;
    prompt.placeholder = 'Write a prompt';
    send.append(workbenchIcon('next-event'));
    prompt.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (!send.disabled) form.requestSubmit();
      }
    };
  } else {
    layout.append(chat, split.element, inspector);
    root.append(header, layout, footer);
  }
  host.append(root);
  function pause() {
    results?.pause();
    const wasPlaying = playing;
    playing = false;
    clearTimeout(timer);
    syncPlayButton();
    if (wasPlaying) playbackChanged();
  }
  function syncPlayButton() {
    const label = playing ? 'Pause' : 'Play';
    if (play.getAttribute('aria-label') === label) return;
    play.setAttribute('aria-label', label);
    play.title = label;
    play.replaceChildren(workbenchIcon(playing ? 'pause' : 'play'));
  }
  function schedule() {
    clearTimeout(timer);
    const snapshot = store.getSnapshot();
    const index = snapshot.cursor ?? 0;
    const next = snapshot.events[index + 1];
    if (!next) {
      pause();
      return;
    }
    timer = setTimeout(
      () => {
        if (!playing) return;
        store.seek(index + 1);
        schedule();
        render();
      },
      playbackDelay(
        snapshot.events[index]?.elapsedMs ?? 0,
        next.elapsedMs,
        speed,
      ),
    );
  }
  let chatFresh: {
    readonly fresh: WorkbenchFresh | null;
    readonly settle: boolean;
  } = { fresh: null, settle: false };
  const visibleFeed = () => (replay.hidden ? live : replay);
  let renderedInspection: {
    readonly cursor: number;
    readonly tab: string;
    readonly mode: string;
    readonly value: string | undefined;
    readonly block: HTMLPreElement;
  } | null = null;
  let renderedReplay: {
    readonly frame: WorkbenchFrame | null;
    readonly lesson: string | undefined;
  } = { frame: null, lesson: undefined };
  function applyChatFresh() {
    markWorkbenchFresh(replay.hidden ? replay : live, null);
    markWorkbenchFresh(visibleFeed(), chatFresh.fresh, {
      settle: chatFresh.settle,
    });
  }
  // The framework commits after this view renders; re-mark when it does.
  // Attributes are not observed, so the marks never retrigger the observer.
  const chatObserver =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver(applyChatFresh);
  for (const feed of [live, replay])
    chatObserver?.observe(feed, {
      childList: true,
      subtree: true,
      characterData: true,
    });

  function planCard(props: {
    readonly title?: string;
    readonly steps?: readonly string[];
  }) {
    const card = element('article', '', 'wb-summary');
    const steps = element('ol');
    for (const step of props.steps ?? []) steps.append(element('li', step));
    card.append(element('h2', props.title ?? 'Waiting for title'), steps);
    return card;
  }

  function render() {
    const snapshot = store.getSnapshot();
    const frame = snapshot.frame;
    const visibleEvents =
      snapshot.cursor === null
        ? snapshot.events
        : snapshot.events.slice(0, snapshot.cursor + 1);
    // The stream grows on every chunk. Scan backwards without copying the
    // entire recording for each lookup.
    function latestEvent(matches: (frame: WorkbenchFrame) => boolean) {
      for (let i = visibleEvents.length - 1; i >= 0; i--) {
        if (matches(visibleEvents[i])) return visibleEvents[i];
      }
      return undefined;
    }
    const sourceEvent = latestEvent(
      (event) =>
        event.turn === (frame?.turn ?? snapshot.turn) &&
        event.kind === 'source' &&
        event.payload !== null &&
        typeof event.payload === 'object' &&
        'source' in event.payload &&
        (event.payload.source === 'provider' ||
          event.payload.source === 'test-fixture' ||
          event.payload.source === 'demo-failure'),
    );
    const payload = sourceEvent?.payload;
    const source =
      payload !== null && typeof payload === 'object' && 'source' in payload
        ? payload.source
        : undefined;
    const sourceLabel = scripted
      ? 'Scripted exchange'
      : commands.lesson?.id === 'local-models'
        ? 'Browser-local model'
        : commands.lesson?.id === 'javascript-runtime'
          ? 'Real QuickJS · no model'
          : commands.lesson?.id === 'agent-decisions' &&
              frame?.history?.agent?.fallback === 'unavailable' &&
              source === 'provider'
            ? 'Classifier unavailable'
            : source === 'demo-failure'
              ? 'Local demo failure'
              : source === 'test-fixture'
                ? 'Test fixture'
                : source === 'provider'
                  ? 'Live model'
                  : 'Awaiting source';
    // A recording has no live source to name.
    provenance.textContent = snapshot.readOnly ? '' : sourceLabel;
    provenance.hidden = snapshot.readOnly;
    const historical = snapshot.cursor !== null;
    // A recording that ended mid-run keeps a captured 'loading' status.
    const busy =
      (snapshot.status === 'loading' && !snapshot.readOnly) ||
      (snapshot.cursor === null && frame?.localModel?.state === 'preparing') ||
      isWorkbenchHistoryBusy(frame?.history?.sdk) ||
      !!frame?.history?.replacement ||
      !!frame?.history?.app.server?.busy;
    const blocked =
      busy ||
      (commands.lesson?.id === 'production-recovery' &&
        (!frame?.production ||
          frame.production.busy ||
          frame.production.attachedThreadId !== frame.production.threadId ||
          frame.production.disposition !== 'idle')) ||
      snapshot.status === 'paused' ||
      !!frame?.workflow?.recoveryRequired ||
      !!frame?.history?.sdk.pendingInterrupts ||
      !!frame?.history?.sdk.recoveryRequired;
    const guided = !!results;
    results?.update(source === 'test-fixture');
    const useRecordedFeed =
      historical &&
      !commands.managedChat &&
      (!guided || resultLesson !== 'tools');
    live.hidden = useRecordedFeed;
    live.inert = historical && options.externalComposer === true;
    replay.hidden = !useRecordedFeed;
    prompt.disabled = historical || blocked;
    if (scripted) {
      const started = Boolean(frame?.turn);
      prompt.hidden = label.hidden = true;
      scenario.hidden = started;
      const caption = started ? 'Run again' : 'Run';
      if (send.firstChild && send.firstChild.textContent !== caption)
        send.firstChild.textContent = caption;
    }
    if (guided)
      prompt.placeholder = frame?.turn ? 'Ask a follow-up' : 'Write a prompt';
    const server = frame?.history?.app.server;
    const serverLesson = commands.lesson?.id;
    const serverUnloaded =
      isWorkbenchLoopbackLesson(serverLesson) &&
      (!server?.threadId ||
        server.access !== 'local-demo' ||
        server.threadId !==
          server.threads?.[serverLesson][server.selectedSlot]);
    send.disabled =
      historical ||
      blocked ||
      serverUnloaded ||
      (commands.lesson?.id === 'local-models' &&
        frame?.localModel?.state !== 'ready');
    stop.disabled = historical || !busy;
    stop.hidden = !busy;
    denyCheckbox.disabled = historical || busy;
    denyCheckbox.checked = historical
      ? visibleEvents.some(
          (event) =>
            event.turn === frame?.turn &&
            event.kind === 'request' &&
            event.payload &&
            typeof event.payload === 'object' &&
            'url' in event.payload &&
            String(event.payload.url).includes('demoDenied=1'),
        )
      : debugDenied;
    const awaitingRecording =
      embed === 'replay' && (!snapshot.readOnly || !snapshot.events.length);
    form.hidden = localOnly || embed === 'replay' || snapshot.readOnly;
    first.disabled = historical || blocked;
    followup.disabled = historical || blocked;
    const statusText = awaitingRecording
      ? 'Waiting for recording'
      : embed === 'replay'
        ? recordedCommit
          ? recordedCommit.slice(0, 7)
          : 'Recorded'
        : `${historical ? 'Replay' : 'Live'} · ${frame?.status ?? snapshot.status}`;
    if (status.textContent !== statusText) status.textContent = statusText;
    // Rebuild the replay feed only when what it shows changes, so a
    // re-render on the same frame keeps the cards and any running fade.
    const replayFrame = useRecordedFeed ? frame : null;
    const replayChanged =
      replayFrame !== renderedReplay.frame ||
      commands.lesson?.id !== renderedReplay.lesson;
    renderedReplay = { frame: replayFrame, lesson: commands.lesson?.id };
    if (replayChanged) replay.replaceChildren();
    if (replayChanged && replayFrame) {
      if (commands.lesson?.format === 'decision') {
        const plan = element('article', '', 'wb-summary');
        plan.setAttribute('aria-label', 'Application plan');
        const steps = element('ol');
        workbenchDecisionPlan.steps.forEach((step) =>
          steps.append(element('li', step)),
        );
        plan.append(element('h2', workbenchDecisionPlan.title), steps);
        replay.append(plan);
      }
      const messages = replayFrame.messages;
      for (const message of messages) {
        if (message.role === 'user') {
          replay.append(element('p', message.content, 'wb-user'));
          continue;
        }
        if (message.decision) {
          const card = element('article', '', 'wb-summary');
          card.setAttribute('aria-label', 'Captured decision');
          card.append(
            element('h2', `Next action: ${message.decision.nextAction}`),
            element(
              'p',
              `Confidence: ${Math.round(message.decision.confidence * 100)}%`,
            ),
          );
          replay.append(card);
          continue;
        }
        if (options.plainTextReplay) {
          replay.append(element('p', message.content, 'wb-assistant'));
          continue;
        }
        // Resolved props: the card shows only what the component receives.
        if (!message.props) continue;
        replay.append(planCard(message.props));
      }
    }
    syncTabs();
    inspectorTabs.sync(
      tabButtons.find((item) => item.textContent === tab)?.id ??
        tabButtons[0].id,
    );
    const onRequests = tab === 'Requests';
    const panelContent = onRequests ? requestsView.element : pair;
    if (tabPanel.firstElementChild !== panelContent)
      tabPanel.replaceChildren(panelContent);
    if (onRequests)
      requestsView.update({
        snapshot,
        busy,
        format: commands.lesson?.format,
        endpoint: commands.lesson?.endpoint,
        source: snapshot.readOnly ? '' : sourceLabel,
      });
    // Preserve the live request selection, but defer the raw event timeline
    // and its detailed inspector until revealed or generation has finished.
    if (results && !snapshot.readOnly && busy && !results.eventsVisible())
      return;
    const onboardingText =
      scripted ||
      commands.lesson?.id === 'conversation' ||
      commands.lesson?.id === 'system-instructions';
    const workflow = frame?.workflow;
    const outcome = frame?.status ?? snapshot.status;
    const applicationForm = readWorkflowForm(snapshot);
    const workflowView =
      commands.lesson?.format === 'workflow' && tab !== 'Requests'
        ? {
            heading:
              (
                {
                  Activities: 'SDK activities',
                  Interrupts: 'SDK pending interrupt batch',
                  State: 'Runtime shared state and SDK lifecycle',
                  UI: 'Application-owned workflow controls',
                  Text: 'Streamed text',
                } as Readonly<Record<string, string>>
              )[tab] ?? 'SDK workflow observation',
            value:
              tab === 'Activities'
                ? (workflow?.activities ?? [])
                : tab === 'Interrupts'
                  ? {
                      pending: workflow?.pendingInterrupts ?? null,
                      isResuming: workflow?.isResuming ?? false,
                      recoveryRequired: workflow?.recoveryRequired ?? false,
                    }
                  : tab === 'Text'
                    ? (workflow?.messages.filter(
                        (message) => message.role === 'assistant',
                      ) ?? [])
                    : tab === 'UI'
                      ? {
                          renderer: 'Application-owned workflow controls',
                          generatedComponents: false,
                          sdkFields: ['state', 'messages', 'pendingInterrupts'],
                        }
                      : {
                          state:
                            workflow?.productionState ??
                            workflow?.state ??
                            null,
                          ...(frame?.production
                            ? { serverApplication: frame.production }
                            : {}),
                          isLoading: workflow?.isLoading ?? false,
                          isResuming: workflow?.isResuming ?? false,
                          finishReason: workflow?.finishReason ?? null,
                          error: workflow?.error ?? null,
                          recoveryRequired: workflow?.recoveryRequired ?? false,
                        },
            detailHeading:
              (
                {
                  Activities: 'Validated progress and linked messages',
                  Interrupts: 'Application approval form and outcome',
                  State: 'Application form and accepted plan',
                  Text: 'Text rendering and request outcome',
                  UI: 'Selected SDK values for application controls',
                } as Readonly<Record<string, string>>
              )[tab] ?? 'Application interpretation',
            detail:
              tab === 'Activities'
                ? {
                    progress:
                      workflow?.activities.flatMap((message) =>
                        isWorkbenchWorkflowProgress(message.content)
                          ? [
                              {
                                id: message.id,
                                stage: message.content.stage,
                                label: message.content.label,
                                links:
                                  message.links ?? message.hashbrownLinks ?? {},
                              },
                            ]
                          : [],
                      ) ?? [],
                    outcome,
                  }
                : tab === 'Interrupts'
                  ? {
                      batchId: workflow?.pendingInterrupts?.id ?? null,
                      applicationForm,
                      outcome,
                      recoveryRequired: workflow?.recoveryRequired ?? false,
                    }
                  : tab === 'Text'
                    ? {
                        renderer: 'Plain text',
                        generatedComponents: false,
                        outcome,
                      }
                    : tab === 'UI'
                      ? {
                          state:
                            workflow?.productionState ??
                            workflow?.state ??
                            null,
                          ...(frame?.production
                            ? { serverApplication: frame.production }
                            : {}),
                          activityIds:
                            workflow?.activities.map((message) => message.id) ??
                            [],
                          pendingBatchId:
                            workflow?.pendingInterrupts?.id ?? null,
                          outcome,
                        }
                      : {
                          applicationForm,
                          acceptedApplication:
                            frame?.production?.application ??
                            frame?.application ??
                            snapshot.application,
                          ...(frame?.production
                            ? { recoveryOperation: frame.production }
                            : {}),
                          outcome,
                        },
          }
        : undefined;
    const history = frame?.history;
    const historyView =
      commands.lesson?.format === 'history' &&
      ['Text', 'UI', 'History', 'Saved text'].includes(tab)
        ? tab === 'Text'
          ? {
              heading: 'Selected SDK assistant text',
              value:
                history?.sdk.messages
                  .filter(
                    (message) =>
                      message['role'] === 'assistant' &&
                      typeof message['content'] === 'string',
                  )
                  .map((message) => message['content'])
                  .join('\n\n') ||
                'No assistant text in the selected SDK history.',
              detailHeading: 'Text rendering and request outcome',
              detail: {
                outcome,
                generatedProps: false,
                messageCount: history?.sdk.messages.length ?? 0,
              },
            }
          : tab === 'UI'
            ? {
                heading: 'Plain text renderer',
                value: {
                  renderer: 'Plain text',
                  generatedProps: false,
                  exposedComponents: [],
                },
                detailHeading: 'Application rendering boundary',
                detail: {
                  outcome,
                  note: 'Captured SDK text is rendered directly. This lesson exposes no generated UI components.',
                },
              }
            : tab === 'History'
              ? {
                  heading: 'Actual SDK transcript and lifecycle',
                  value: history?.sdk ?? null,
                  detailHeading: 'Application-retained text copy',
                  detail: {
                    retained: history?.app.retained ?? null,
                    action: history?.app.action ?? null,
                    replacementIntent: history?.replacement ?? null,
                    error: history?.app.error ?? null,
                  },
                }
              : {
                  heading: 'Last-read browser text document',
                  value: {
                    selectedSlot: history?.app.selectedSlot ?? null,
                    cachedRead: history?.app.saved ?? null,
                  },
                  detailHeading: 'Current operation and save eligibility',
                  detail: {
                    action: history?.app.action ?? null,
                    replacementIntent: history?.replacement ?? null,
                    error: history?.app.error ?? null,
                    canSave: canSaveWorkbenchHistory(snapshot),
                    successfulGeneration:
                      history?.successfulGeneration ?? false,
                    note: 'Cached explicit read; browser storage is origin-local and unencrypted. Do not store secrets.',
                  },
                }
        : undefined;
    const uiView = workbenchUiInspection(tab, snapshot, commands.lesson?.id);
    const recipeView =
      options.inspection?.(tab, snapshot) ??
      workbenchLocalInspection(tab, snapshot, commands.lesson?.id) ??
      workbenchJavaScriptInspection(tab, snapshot, commands.lesson?.id) ??
      uiView ??
      workbenchAuthoringInspection(tab, snapshot, commands.lesson?.id) ??
      workbenchServerInspection(tab, history?.app.server) ??
      historyView ??
      workflowView ??
      (onboardingText
        ? tab === 'UI'
          ? {
              heading: 'Plain text renderer',
              value: {
                renderer: 'Plain text',
                generatedProps: false,
                exposedComponents: [],
              },
              detailHeading: 'Text rendering and request outcome',
              detail: {
                content: frame?.json ?? '',
                outcome: frame?.status ?? snapshot.status,
                note: 'Assistant text is rendered directly without a UI schema or exposed components.',
              },
            }
          : undefined
        : workbenchRecipeInspection(snapshot, commands.lesson?.format, tab));
    const topHeading =
      recipeView?.heading ??
      (tab === 'Instructions'
        ? 'Browser declaration and effective provider policy'
        : tab === 'Text'
          ? 'Streamed text'
          : tab === 'JSON'
            ? commands.lesson?.format === 'decision'
              ? 'Decision response'
              : 'Model output'
            : tab === 'Schema'
              ? 'Response contract'
              : tab === 'Transform'
                ? 'Mapped provider request'
                : tab === 'UI'
                  ? commands.lesson?.format === 'decision'
                    ? 'Application-owned choice'
                    : commands.lesson?.format === 'structured'
                      ? 'Application-rendered plan'
                      : 'Trusted component'
                  : tab === 'State'
                    ? 'Application state'
                    : 'Requests and tools');
    const selectedIndex = snapshot.cursor ?? snapshot.events.length - 1;
    // Computed once per render. The inspector marks the raw stream; the chat
    // marks resolved props, since that is what the card receives.
    const streamSettle = workbenchSettleAt(snapshot.events, selectedIndex);
    const streamFresh = streamSettle
      ? { fresh: streamSettle, settle: true }
      : {
          fresh: workbenchFreshAt(snapshot.events, selectedIndex),
          settle: false,
        };
    {
      const marksChat =
        commands.lesson?.id === 'generative-ui' ||
        commands.lesson?.id === 'first-plan';
      const settled = marksChat
        ? workbenchSettleAt(
            snapshot.events,
            selectedIndex,
            workbenchResolvedProps,
          )
        : null;
      chatFresh = settled
        ? { fresh: settled, settle: true }
        : {
            fresh: marksChat
              ? workbenchFreshAt(
                  snapshot.events,
                  selectedIndex,
                  workbenchResolvedProps,
                )
              : null,
            settle: false,
          };
      applyChatFresh();
    }
    const requestContext =
      frame?.kind === 'request' ||
      frame?.kind === 'tool' ||
      frame?.kind === 'response'
        ? frame
        : (latestEvent(
            (event) =>
              event.turn === (frame?.turn ?? snapshot.turn) &&
              event.kind === 'response' &&
              event.payload !== null &&
              typeof event.payload === 'object' &&
              'status' in event.payload &&
              Number(event.payload.status) >= 400,
          ) ??
          latestEvent(
            (event) =>
              event.turn === (frame?.turn ?? snapshot.turn) &&
              event.kind === 'tool',
          ) ??
          latestEvent(
            (event) =>
              event.turn === (frame?.turn ?? snapshot.turn) &&
              event.kind === 'request',
          ));
    const browserPolicyObserved = visibleEvents.some((event) => {
      if (event.kind !== 'request' || event.turn !== frame?.turn) return false;
      const request = event.payload as {
        input?: { messages?: readonly { role?: string; content?: unknown }[] };
      } | null;
      return request?.input?.messages?.some(
        (message) =>
          message.role === 'system' &&
          message.content === workbenchBrowserInstructions,
      );
    });
    const transform = frame?.transformation;
    const transformFields = (
      value: NonNullable<typeof transform>['before'],
    ) => ({
      model: value.model,
      toolNames: value.toolNames,
      responseFormat:
        value.responseFormat &&
        typeof value.responseFormat === 'object' &&
        'type' in value.responseFormat
          ? value.responseFormat.type
          : value.responseFormat,
      store: value.store,
      maxOutputTokens: value.maxOutputTokens,
    });
    const value = recipeView
      ? recipeView.value
      : tab === 'Instructions'
        ? {
            browser: {
              origin: 'Browser configuration',
              policy: browserPolicyObserved
                ? workbenchBrowserInstructions
                : 'Waiting for the captured browser request',
            },
            effective:
              frame?.instructions ??
              'Waiting for the actual OpenAI adapter mapping callback',
          }
        : tab === 'Text'
          ? frame?.json || 'Waiting for text'
          : tab === 'Transform'
            ? transform
              ? {
                  before: transformFields(transform.before),
                  after: {
                    ...transformFields(transform.after),
                    addedInstructions:
                      transform.before.instructions &&
                      (transform.after.instructions ?? '').startsWith(
                        transform.before.instructions,
                      )
                        ? (transform.after.instructions ?? '')
                            .slice(transform.before.instructions.length)
                            .trim()
                        : transform.after.instructions,
                  },
                }
              : 'Waiting for the actual provider transformation callback'
            : tab === 'Schema'
              ? s.toJsonSchema(
                  getWorkbenchPlanSchema(
                    workbenchLessons.find(
                      (lesson) => lesson.id === commands.lesson?.id,
                    )?.id ?? 'schemas',
                  ),
                )
              : tab === 'JSON'
                ? frame?.json || 'Waiting for model output'
                : tab === 'UI'
                  ? commands.lesson?.format === 'decision'
                    ? {
                        renderer: 'Application-owned decision card',
                        generatedProps: false,
                      }
                    : commands.lesson?.format === 'structured'
                      ? {
                          renderer: 'Application-owned plan card',
                          fields: ['title', 'steps'],
                        }
                      : {
                          component: 'SummaryCard',
                          children: false,
                          inputs: {
                            title: 'string',
                            steps: 'streaming string[]',
                          },
                        }
                  : tab === 'State'
                    ? (frame?.application ?? snapshot.application)
                    : visibleEvents
                        .filter(
                          (event) =>
                            event.kind === 'request' || event.kind === 'tool',
                        )
                        .map((event) => ({
                          sequence: event.sequence,
                          turn: event.turn,
                          kind: event.kind,
                          payload: event.payload,
                        }));
    const milestones = rawEvents
      ? withWorkbenchMilestoneIds(
          snapshot.events.map((event, index) => ({
            index,
            turn: event.turn,
            label: workbenchEventLabel(event, commands.lesson?.format),
          })),
        )
      : workbenchMilestones(snapshot.events, commands.lesson?.format);
    const activeMilestone = milestones
      .filter((item) => item.index <= selectedIndex)
      .at(-1);
    const bottomHeading =
      recipeView?.detailHeading ??
      (tab === 'Transform'
        ? 'Preserved mapped fields'
        : tab === 'Schema'
          ? 'Preview validation'
          : tab === 'JSON' || tab === 'UI'
            ? commands.lesson?.format === 'decision'
              ? 'Typed choice and confidence'
              : commands.lesson?.format === 'structured'
                ? 'Typed plan'
                : 'Resolved props'
            : tab === 'State'
              ? 'Selected moment'
              : requestContext?.kind === 'tool'
                ? 'Browser tool result'
                : 'Request payload');
    const bottomValue = recipeView
      ? recipeView.detail
      : tab === 'Transform'
        ? (transform?.preserved ?? null)
        : tab === 'Schema'
          ? {
              preview: frame?.props ?? null,
              passesApplicationRules: isWorkbenchPlan(frame?.props),
              responseStatus: frame?.status ?? snapshot.status,
              note: 'Preview values do not authorize applying a plan.',
            }
          : tab === 'JSON' || tab === 'UI'
            ? commands.lesson?.format === 'decision'
              ? (frame?.decision ?? null)
              : frame?.props
            : tab === 'State'
              ? workbenchStateMoment(frame, snapshot, commands.lesson?.format)
              : requestContext?.payload;
    const rawValue =
      commands.lesson?.format === 'history'
        ? {
            sdk: frame?.history?.sdk ?? null,
            event: {
              kind: frame?.kind,
              source: frame?.source,
              payload: frame?.payload,
            },
          }
        : commands.lesson?.format === 'workflow'
          ? {
              sdk: frame?.workflow ?? null,
              event: {
                kind: frame?.kind,
                source: frame?.source,
                payload: frame?.payload,
              },
            }
          : tab === 'Transform' && transform
            ? transform
            : frame?.payload;
    const modes = workbenchInspectorModes({
      tab: tab.toLowerCase(),
      format: commands.lesson?.format,
      frame,
      application: value,
      top: { heading: topHeading, value },
      bottom: { heading: bottomHeading, value: bottomValue },
      raw: rawValue,
      recipe: !!recipeView,
    });
    const remembered = modeMemory.get(tab);
    const modeId = modes.some((mode) => mode.id === remembered)
      ? (remembered as string)
      : defaultInspectorMode(tab.toLowerCase(), modes);
    const mode = modes.find((item) => item.id === modeId) ?? modes[0];
    // The title names the tab's subject, never the selected mode.
    const descriptor =
      value && typeof value === 'object' && 'component' in value
        ? value.component
        : undefined;
    const componentName =
      tab === 'UI'
        ? (frame?.uiComponent ??
          (typeof descriptor === 'string' ? descriptor : undefined))
        : undefined;
    const title =
      componentName ??
      (tab === 'JSON'
        ? 'Model output'
        : tab === 'State'
          ? 'Application state'
          : topHeading);
    if (capturedHeading.textContent !== title) {
      capturedHeading.textContent = title;
      capturedHeading.title = title;
    }
    modeControl.element.hidden = onRequests;
    if (!onRequests) modeControl.sync(modes, mode.id);
    // The panel is off-screen on the Requests tab; skip highlighting it.
    if (!onRequests)
      if (tab === 'State' && mode.id === 'tree') {
        const previousFrame = snapshot.events[selectedIndex - 1];
        // Recipe lessons derive state per render, not per frame: no highlight.
        const previousTree =
          !recipeView && previousFrame
            ? workbenchStateTreeValue(
                previousFrame,
                snapshot,
                commands.lesson?.format,
              )
            : undefined;
        stateTree.update(mode.value, previousTree);
        // Keep the same node attached so focus and scroll survive a render.
        [...inspection.childNodes]
          .filter((node) => node !== stateTree.element)
          .forEach((node) => node.remove());
        if (stateTree.element.parentNode !== inspection)
          inspection.prepend(stateTree.element);
      } else {
        // Keep the block when nothing it shows changed, so a re-render on
        // the same frame does not restart the fresh mark's fade.
        const shown = {
          cursor: selectedIndex,
          tab,
          mode: mode.id,
          value:
            typeof mode.value === 'string'
              ? mode.value
              : JSON.stringify(mode.value),
        };
        const unchanged =
          renderedInspection !== null &&
          inspection.firstChild === renderedInspection.block &&
          renderedInspection.cursor === shown.cursor &&
          renderedInspection.tab === shown.tab &&
          renderedInspection.mode === shown.mode &&
          renderedInspection.value === shown.value;
        if (unchanged)
          while (inspection.lastChild !== renderedInspection?.block)
            inspection.lastChild?.remove();
        else
          rebuildKeepingFocus(inspection, 'data-sequence', () => {
            const block = pre(mode.value ?? undefined, tab);
            if (
              mode.id === 'streaming' &&
              mode.value !== null &&
              mode.value !== undefined &&
              block.dataset.language === 'json'
            )
              block.replaceChildren(
                renderWorkbenchFreshJson(mode.value, streamFresh.fresh, {
                  settle: streamFresh.settle,
                }),
              );
            inspection.replaceChildren(block);
            renderedInspection = { ...shown, block };
          });
      }
    const failed = (frame?.status ?? snapshot.status) === 'error';
    const denial =
      failed &&
      debugging &&
      workbenchDemoDenial(
        latestEvent(
          (event) =>
            event.turn === frame?.turn &&
            (event.kind === 'request' || event.kind === 'response'),
        ),
      );
    const issueText = denial
      ? workbenchDemoRecovery
      : commands.lesson?.format === 'workflow' &&
          frame?.workflow?.recoveryRequired
        ? 'Resume failed after acknowledgement. Start a new conversation.'
        : 'The request failed. Check the server, return to live, and send again.';
    if (failed && onRequests) {
      // The Requests view persists, so keep one alert node: inserting it again
      // on every render could announce it again.
      requestsIssue ??= element('p', issueText);
      requestsIssue.setAttribute('role', 'alert');
      if (requestsIssue.textContent !== issueText)
        requestsIssue.textContent = issueText;
      if (requestsIssue.parentElement !== requestsView.element)
        requestsView.element.append(requestsIssue);
    } else {
      requestsIssue?.remove();
      requestsIssue = undefined;
    }
    if (failed && !onRequests) {
      const issue = element('p', issueText);
      issue.setAttribute('role', 'alert');
      inspection.append(issue);
    }
    rawToggle.setAttribute('aria-pressed', String(rawEvents));
    const total = snapshot.events.length;
    rebuildKeepingFocus(events, 'data-index', () => {
      events.replaceChildren();
      milestones.forEach(({ index, label, id }) => {
        const event = snapshot.events[index];
        const item = button(label, () => {
          pause();
          store.seek(index);
        });
        item.disabled = busy;
        item.dataset.index = String(index);
        item.dataset.milestone = id;
        item.style.left = `${workbenchTickPercent(index, total)}%`;
        item.setAttribute(
          'aria-label',
          `${label}. Turn ${event.turn}, event ${index + 1}: ${event.kind}, ${event.elapsedMs} milliseconds`,
        );
        item.setAttribute(
          'aria-pressed',
          String(index === activeMilestone?.index),
        );
        item.toggleAttribute('data-at-playhead', index === selectedIndex);
        events.append(item);
      });
    });
    segments.replaceChildren(
      ...workbenchTurnSegments(snapshot.events).map(({ start, end }) => {
        const segment = element('div', '', 'wb-segment');
        const left = workbenchTickPercent(start, total);
        segment.style.left = `${left}%`;
        segment.style.width = `${workbenchTickPercent(end, total) - left}%`;
        segment.style.setProperty(
          '--wb-fill',
          `${workbenchSegmentFill({ start, end }, selectedIndex, total)}%`,
        );
        return segment;
      }),
    );
    const flagTurn = snapshot.events[selectedIndex]?.turn;
    flag.textContent =
      total && flagTurn !== undefined
        ? [`Turn ${flagTurn}`, activeMilestone?.label]
            .filter(Boolean)
            .join(' · ')
        : '';
    const flagPercent = workbenchTickPercent(selectedIndex, total);
    flag.style.left = total ? `${flagPercent}%` : '';
    const anchor = workbenchFlagAnchor(flagPercent);
    if (total && anchor !== 'middle') flag.dataset.anchor = anchor;
    else delete flag.dataset.anchor;
    previous.disabled = busy || selectedIndex <= 0;
    next.disabled = busy || selectedIndex >= total - 1;
    previousTurn.disabled =
      busy || adjacentTurnIndex(snapshot.events, snapshot.cursor, -1) === null;
    nextTurn.disabled =
      busy || adjacentTurnIndex(snapshot.events, snapshot.cursor, 1) === null;
    seek.max = String(Math.max(0, total - 1));
    seek.value = String(snapshot.cursor ?? total - 1);
    seek.disabled = busy || !total;
    seek.setAttribute(
      'aria-valuetext',
      frame
        ? `Turn ${frame.turn} · Event ${selectedIndex + 1} of ${total} · ${activeMilestone?.label ?? workbenchEventLabel(frame, commands.lesson?.format)} · ${formatPlaybackSeconds(frame.elapsedMs)}`
        : 'No captured events',
    );
    play.disabled = busy || total < 2;
    syncPlayButton();
    returnLive.hidden = embed === 'replay' || snapshot.readOnly;
    returnLive.disabled = embed === 'replay' || !historical;
    returnLive.toggleAttribute('data-live', !historical);
    liveLabel.data = historical ? 'Return to live' : 'LIVE';
    const last = snapshot.events.at(-1);
    timing.textContent =
      frame && last
        ? `${formatPlaybackSeconds(frame.elapsedMs)} / ${formatPlaybackSeconds(last.elapsedMs)}`
        : 'No captured events';
    queueMicrotask(() => {
      if (guided) return;
      if (historical) {
        const feed = visibleFeed();
        feed.scrollTop = feed.scrollHeight;
      } else if (following) live.scrollTop = live.scrollHeight;
    });
  }
  // Open the current lesson's section for this visit without saving it. (A later
  // persisted layout write saves the whole layout, expansion included; accepted.)
  if (!embed && !options.fixedSidebarTopic) {
    const currentSection = workbenchLessonGroups.find(({ lessons }) =>
      lessons.includes(
        (commands.lesson?.id ?? 'generative-ui') as WorkbenchLessonId,
      ),
    )?.id;
    const saved = layoutStore.get();
    if (currentSection && saved.collapsed.includes(currentSection))
      layoutStore.set(workbenchExpandSection(saved, currentSection), {
        persist: false,
      });
  }
  renderLayout();
  const unsubscribeLayout = layoutStore.subscribe(renderLayout);
  const unsubscribe = store.subscribe(render);
  render();
  const lessonId = commands.lesson?.id;
  const captureLesson =
    workbenchLessons.find((lesson) => lesson.id === lessonId)?.id ??
    getWorkbenchLesson(globalThis.location?.search ?? '').id;
  const captureFramework =
    commands.framework.toLowerCase() === 'angular' ? 'angular' : 'react';
  const captureSource = {
    root,
    capture: (recordedAt: string) =>
      createWorkbenchCapture(store.getSnapshot(), {
        lesson: captureLesson,
        framework: captureFramework,
        recordedAt,
      }),
  };
  captureSources.push(captureSource);
  exposeWorkbenchCapture();
  if (embed) results?.follow(embed);
  const messages = embed
    ? attachWorkbenchMessages({
        mode: embed,
        lesson: captureLesson,
        framework: captureFramework,
        format: commands.lesson?.format,
        store,
        isPlaying: () => playing || !!results?.isPlaying(),
        play: startPlayback,
        autoplay: results?.autoplay,
        measure: () => results?.panel.offsetHeight ?? 0,
        showSource: results?.showSource,
        linkSource: results?.linkSource,
        pause,
        loaded: (commit) => {
          recordedCommit = commit;
          results?.firstStep();
          render();
        },
      })
    : null;
  if (messages) {
    playbackChanged = messages.playbackChanged;
    focusChanged = messages.focus;
  }
  const resize =
    messages && results && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const height = results.panel.offsetHeight;
          if (height) messages.resize(height);
        })
      : null;
  if (results) resize?.observe(results.panel);
  return {
    live,
    pause,
    navigation: (value) => {
      const initial = !navigation;
      navigation = value;
      if (results && !embed) {
        if (value.workspace && value.activeId === value.currentId) {
          results.connect(value.workspace, value.currentId === '1');
          if (value.currentId !== '1') value.workspace.liveId = value.currentId;
        }
        if (
          initial &&
          value.activeId === value.currentId &&
          value.currentId === (mode === 'live' ? '2' : '1')
        ) {
          results.follow(mode === 'live' ? 'live' : 'replay');
        }
        if (
          initial &&
          value.currentId === '1' &&
          !store.getSnapshot().events.length
        ) {
          void results.load();
          if (mode === 'live') value.create();
        }
      }
      renderNavigation();
    },
    dispose: () => {
      const captureIndex = captureSources.indexOf(captureSource);
      if (captureIndex >= 0) captureSources.splice(captureIndex, 1);
      exposeWorkbenchCapture();
      resize?.disconnect();
      results?.dispose();
      chatObserver?.disconnect();
      messages?.dispose();
      detachScrub();
      requestsView.dispose();
      inspectorTabs.dispose();
      moreMenu.dispose();
      modeControl.dispose();
      pause();
      document.removeEventListener('keydown', onShortcut);
      document.removeEventListener('click', onOverlayClick);
      nav.removeEventListener('focusout', onNavFocusOut);
      stackedQuery?.removeEventListener?.('change', renderLayout);
      unsubscribe();
      unsubscribeLayout();
      split.dispose();
      root.remove();
    },
  };
}
