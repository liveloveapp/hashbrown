import {
  followWorkspace,
  switchWorkspace,
  type WorkbenchPosition,
} from './workbench-handoff';
import { rememberFramework } from './workbench-sdk';
import {
  isScriptedLesson,
  lessonPrompts,
  workbenchRunChoice,
  workbenchScriptedSource,
} from './workbench-lesson-prompts';
import {
  requiresLocalWorkbenchServer,
  workbenchLessons,
} from './workbench-lessons';
import { workbenchLessonIcons } from './workbench-icons';
import type { ResultLesson } from './workbench-guided-lessons';
import type { WorkbenchSourceSnippet } from './workbench-source-pane';
import type { SourceFocus } from './workbench-source-focus';
import {
  sameWorkbenchPlan,
  type WorkbenchFrame,
  type WorkbenchStore,
} from './workbench';
import { isRecord, parseWorkbenchCapture } from './workbench-capture';
import { workbenchApplicationInput } from './workbench-recipe-input';
import { createSourcePane } from './workbench-source-pane';
import type { WorkbenchShortcut } from './workbench-player';
import { renderWorkbenchCode } from './workbench-highlight';
import {
  workbenchActorIcon,
  workbenchIcon,
  type WorkbenchIconName,
} from './workbench-icons';
import {
  type ResultStep,
  resultSteps,
  resultTurns,
} from './workbench-result-steps';

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text = '',
) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function action(label: string, click: () => void, icon?: WorkbenchIconName) {
  const el = node('button', '', label);
  el.type = 'button';
  el.onclick = click;
  if (icon) el.prepend(workbenchIcon(icon));
  return el;
}
function control(label: string, icon: WorkbenchIconName, click: () => void) {
  const el = action('', click, icon);
  el.setAttribute('aria-label', label);
  el.title = label;
  return el;
}

function planLabel(frame: WorkbenchFrame, proposed: boolean): string {
  if (frame.kind === 'accept')
    return 'Saved · Revision ' + frame.application.revision;
  if (
    frame.kind === 'complete' &&
    isRecord(frame.payload) &&
    frame.payload.finishReason === 'stop' &&
    sameWorkbenchPlan(frame.props, frame.application.plan)
  )
    return 'Saved plan · Revision ' + frame.application.revision;
  if (frame.uiComponent === 'PlanReading') return 'Read-only report';
  if (!proposed) return '';
  return frame.application.plan ? 'Proposed update' : 'Proposed plan';
}

function showsMarkdown(tools: boolean, focus: SourceFocus) {
  return !tools && focus !== 'prompt' && focus !== 'error';
}

function inspection(frame: WorkbenchFrame, tools: boolean, focus: SourceFocus) {
  if (showsMarkdown(tools, focus)) {
    return frame.kind === 'parsed' && frame.recipe?.kind === 'text'
      ? frame.recipe.markdown
      : frame.json;
  }
  if (
    focus === 'call' &&
    isRecord(frame.payload) &&
    frame.payload['type'] === 'TOOL_CALL_START'
  ) {
    const { type, toolCallName } = frame.payload;
    return JSON.stringify({ type, toolCallName }, null, 2);
  }
  if (frame.kind === 'event' && frame.json) return frame.json;
  if (frame.kind === 'request' && isRecord(frame.payload)) {
    const input = frame.payload['input'];
    if (
      isRecord(input) &&
      Array.isArray(input['messages']) &&
      input['messages'].length
    )
      return JSON.stringify(input['messages'].at(-1), null, 2);
  }
  const data =
    frame.kind === 'parsed' || frame.kind === 'complete'
      ? (frame.props ?? frame.payload)
      : frame.payload;
  return JSON.stringify(data, null, 2) ?? '';
}

function inspectCode(
  text: string,
  focus: SourceFocus,
  tools: boolean,
  marker?: string,
) {
  const fragment = renderWorkbenchCode(
    text,
    showsMarkdown(tools, focus) ? 'markdown' : 'json',
  );
  function token(kind: string, match?: RegExp) {
    const selector = '.wb-tok-' + kind;
    if (!match) return fragment.querySelector(selector);
    return Array.from(fragment.querySelectorAll(selector)).find((el) =>
      match.test(el.textContent ?? ''),
    );
  }
  function activeToken() {
    switch (focus) {
      case 'call':
        return token('string', /^"readContext"$/);
      case 'handler':
        return token('number');
      case 'continuation':
        return token('string', /^"tool"$/);
      case 'component':
        return token('key', /^"SummaryCard"$/) ?? token('key');
      case 'schema':
        return token('key', /^"steps"$/);
      case 'plan':
        return Array.from(fragment.querySelectorAll('.wb-tok-string')).at(-1);
      case 'markdown':
        return token('heading');
      case 'parse':
        return token('emphasis') ?? token('heading');
      case 'render':
        return token('marker') ?? token('emphasis') ?? token('heading');
      case 'marker':
      case 'citation':
      case 'definition':
        return Array.from(fragment.querySelectorAll('.wb-tok-link')).find(
          (el) => el.textContent === marker,
        );
      default:
        return null;
    }
  }
  const target = activeToken();
  if (target) {
    const mark = document.createElement('mark');
    mark.textContent = target.textContent;
    target.replaceChildren(mark);
  }
  return fragment;
}

/** The selected side panel and most recent live conversation belong to one lesson. */
export interface LessonWorkspace {
  pane?: 'inspect' | 'source' | 'closed';
  liveId?: string;
  draft?: () => WorkbenchPosition['draft'];
  replay?: {
    cursor: () => Pick<WorkbenchPosition, 'turn' | 'step'>;
    resume: (value: WorkbenchPosition) => void;
  };
  source?: ReturnType<typeof createSourcePane>;
}

/** A framework-owned result with a shared step player, composer and contextual work area. */
export function createWorkbenchResults(options: {
  lesson: ResultLesson;
  framework: string;
  store: WorkbenchStore;
  embedded: boolean;
  startLive: () => void;
  example: () => void;
  composer: HTMLFormElement;
  events: HTMLElement;
  revealEvents: () => void;
  player: HTMLElement;
  pausePlayback: () => void;
  playbackChanged: () => void;
  focusChanged: (focus: SourceFocus) => void;
  sourceClosed: () => void;
}) {
  const { lesson, framework, store, embedded } = options;
  const tools = lesson === 'tools';
  const prose = lesson === 'prose';
  const extended = !tools && !prose;
  const meta = workbenchLessons.find((item) => item.id === lesson);
  const localOnly =
    !!meta && requiresLocalWorkbenchServer(meta, location.hostname);
  const icon = workbenchLessonIcons[lesson];
  const sdk = framework.toLowerCase();
  const panel = node('section', 'wb-results');
  panel.setAttribute('aria-label', 'Result and steps');
  panel.dataset.lesson = lesson;
  const top = node('div', 'wb-result-top');
  const title = node('strong', '', meta?.title ?? lesson);
  title.prepend(workbenchIcon(icon));
  const controller = new AbortController();
  const ownSource = createSourcePane(lesson, sdk, controller.signal);
  const sourcePane = ownSource.pane;
  let workspace: LessonWorkspace = {};
  let pane: LessonWorkspace['pane'] = 'closed';
  const stepsButton = action('Steps', () => selectPane('closed'), 'raw-events');
  const inspect = action(
    'Inspect',
    () => selectPane(pane === 'inspect' ? 'closed' : 'inspect'),
    'braces',
  );
  const source = action(
    'Source',
    () => selectPane(pane === 'source' ? 'closed' : 'source'),
    'file-code',
  );
  const modes = node('div', 'wb-result-modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Run mode');
  const example = action('Example', () => {
    if (!store.getSnapshot().readOnly) {
      pause();
      options.example();
    }
  });
  const runChoice = workbenchRunChoice(lesson);
  const live = action(runChoice ?? 'Run', () => {
    pause();
    if (store.getSnapshot().readOnly) options.startLive();
    else latest.click();
  });
  modes.append(example, live);
  const state = node('span', 'wb-recorded');
  state.setAttribute('role', 'status');
  top.append(title);
  if (!embedded && runChoice) top.append(modes);
  const views = node('div', 'wb-result-views');
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Run details');
  views.append(stepsButton, inspect, source);
  const log = node('section', 'wb-result-log');
  log.hidden = true;
  const back = action(
    'Back to Inspect',
    () => {
      selectPane('inspect');
      raw.focus();
    },
    'previous-event',
  );
  const raw = action(
    'Raw events and inspector',
    () => {
      pause();
      showLog(Boolean(log.hidden));
      if (!log.hidden) {
        options.revealEvents();
        back.focus();
      }
    },
    'raw-events',
  );
  raw.setAttribute('aria-expanded', 'false');
  log.append(back, options.events, options.player);
  log.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    back.click();
  });
  function showLog(visible: boolean) {
    log.hidden = !visible;
    raw.setAttribute('aria-expanded', String(visible));
    for (const section of [top, grid, footer, failure]) section.inert = visible;
  }
  const latest = action(
    'Latest',
    () => {
      pause();
      store.live();
      options.composer.querySelector('textarea')?.focus();
    },
    'next-turn',
  );
  function selectPane(value: LessonWorkspace['pane']) {
    if (embedded && pane === 'source' && value !== 'source')
      options.sourceClosed();
    pane = value;
    workspace.pane = value;
    if (!log.hidden) {
      options.pausePlayback();
      showLog(false);
    }
    syncPane();
    showCode();
  }
  let focus: SourceFocus = 'prompt';
  let inspected: WorkbenchFrame | undefined;
  function showCode() {
    const frame = store.getSnapshot().frame;
    if (inspector.hidden || !frame || inspected === frame) return;
    inspected = frame;
    const evidence = steps[current]?.detail;
    const value = evidence?.data ?? frame.payload;
    const text = extended
      ? typeof value === 'string'
        ? value
        : (JSON.stringify(value, null, 2) ?? '')
      : inspection(frame, tools, focus);
    const marker = steps[current]?.marker ?? '';
    if (
      code.dataset.focus === focus &&
      code.dataset.marker === marker &&
      code.textContent === text
    )
      return;
    code.dataset.focus = focus;
    code.dataset.marker = marker;
    code.replaceChildren(
      extended
        ? renderWorkbenchCode(
            text,
            evidence?.language ?? (typeof value === 'string' ? 'text' : 'json'),
          )
        : inspectCode(text, focus, tools, marker),
    );
    code.hidden = !text;
  }
  function syncPane() {
    // Keep the chosen Example pane when Live can only offer local setup.
    const setupOnly =
      localOnly && !store.getSnapshot().readOnly && !loadingExample;
    panel.classList.toggle('is-local-setup', setupOnly);
    stepsButton.hidden = inspect.hidden = setupOnly;
    stepsButton.setAttribute('aria-pressed', String(pane === 'closed'));
    rail.hidden = setupOnly || pane !== 'closed';
    inspect.setAttribute('aria-pressed', String(pane === 'inspect'));
    source.setAttribute('aria-pressed', String(pane === 'source'));
    inspector.hidden = setupOnly || pane !== 'inspect';
    const current = workspace.source ?? ownSource;
    if (current.pane.parentElement === grid) {
      current.pane.hidden = pane !== 'source';
      if (!current.pane.hidden) {
        current.focus(focus);
        void current.load();
      }
    }
  }
  const ask = node('div', 'wb-result-ask');
  ask.setAttribute('role', 'group');
  ask.setAttribute('aria-label', 'Your message');
  const prompt = node('span', 'wb-result-prompt');
  const turns = node('div', 'wb-result-turns');
  turns.setAttribute('role', 'group');
  turns.setAttribute('aria-label', 'Conversation turn');
  top.append(state, turns, views);
  ask.append(prompt);
  const grid = node('div', 'wb-result-grid');
  const preview = node('section', 'wb-result-preview');
  preview.setAttribute('aria-label', 'Result');
  const sdkSwitch = node('nav', 'wb-sdk');
  sdkSwitch.setAttribute('aria-label', 'Framework');
  const links = ['React', 'Angular'].map((name) => {
    const link = node('a', '', name);
    if (name === framework) link.setAttribute('aria-current', 'page');
    const logo = node('img', '');
    logo.src = '/' + name.toLowerCase() + '.svg';
    logo.alt = '';
    logo.width = logo.height = 16;
    link.prepend(logo);
    link.addEventListener('click', (event) => {
      if (!link.hasAttribute('href') || event.defaultPrevented) return;
      rememberFramework(name === 'React' ? 'react' : 'angular');
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const mode =
        store.getSnapshot().readOnly || loadingExample ? 'replay' : 'live';
      switchWorkspace(link, lesson, mode, position(mode));
    });
    sdkSwitch.append(link);
    return link;
  });
  const saved = node('div', 'wb-result-saved');
  const output = node('div', 'wb-result-output');
  const activity = node('div', 'wb-result-activity');
  const operation = node('code', '');
  const status = node('span', '');
  activity.append(workbenchIcon('wrench'), operation, status);
  const empty = node('p', 'wb-result-empty');
  const welcome = node('div', 'wb-result-welcome');
  welcome.append(
    workbenchIcon(icon),
    node(
      'strong',
      '',
      tools
        ? 'Generate a two-step plan'
        : prose
          ? 'Render a Markdown answer'
          : meta?.title,
    ),
    node('p', '', lessonPrompts[lesson]),
  );
  const evidence = node('div', 'wb-result-evidence');
  const comparison = node('span', 'wb-result-original');
  const compare = action(
    'Compare with turn 1',
    () => {
      comparison.hidden = !comparison.hidden;
      compare.setAttribute('aria-expanded', String(!comparison.hidden));
    },
    'branch',
  );
  const reference = action('', () => {
    selectPane('inspect');
    raw.focus();
  });
  // Both renderers expose native document references. Follow the recorded
  // selection in this turn without dispatching a new live citation event.
  output.addEventListener('click', (event) => {
    const link =
      event.target instanceof Element
        ? event.target.closest('[role="doc-noteref"]')
        : null;
    if (!link) return;
    event.preventDefault();
    if (!store.getSnapshot().readOnly && store.getSnapshot().cursor === null) {
      selectPane('inspect');
      return;
    }
    const index = store
      .getSnapshot()
      .events.findIndex(
        (item) =>
          item.turn === turn &&
          item.kind === 'choose' &&
          item.citation?.number === Number(link.textContent),
      );
    if (index >= 0) {
      move(index);
      reference.click();
    }
  });
  const hint = node('span', '');
  evidence.append(hint, compare, comparison, reference);
  const content = node('div', 'wb-result-content');
  const reply = node('div', 'wb-result-reply');
  if (isScriptedLesson(lesson)) {
    title.append(
      node('span', 'wb-scripted-source', workbenchScriptedSource(lesson)),
    );
  }
  const pendingOperation = node('div', 'wb-result-operation');
  pendingOperation.hidden = true;
  reply.append(pendingOperation, activity, saved, output, empty);
  content.append(ask, welcome, reply);
  const body = node('div', 'wb-result-body');
  const decision = node('div', 'wb-result-decision');
  const decisionLabel = node('span', '');
  decision.append(decisionLabel);
  body.append(content, decision);
  preview.append(body, evidence);
  const rail = node('section', 'wb-result-rail');
  const list = node('div', 'wb-result-list');
  const toggle = action('All steps', () => {
    const open = rail.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Collapse' : 'All steps';
  });
  toggle.className = 'wb-all-steps';
  toggle.setAttribute('aria-expanded', 'false');
  const pending = node('div', 'wb-result-pending');
  const outline = extended
    ? []
    : tools
      ? [
          ['Model', 'Choose a tool'],
          ['Browser', 'Read the current plan'],
          ['Hashbrown', 'Validate component props'],
          [framework, 'Render the plan'],
        ]
      : [
          ['Model', 'Stream Markdown'],
          ['Hashbrown', 'Parse the response'],
          [framework, 'Render text and citations'],
        ];
  function renderActor(row: HTMLElement, actor: string, label: string) {
    const words = node('span', '');
    words.append(node('small', '', actor), label);
    row.append(workbenchActorIcon(actor), words);
    row.dataset.actor = actor;
  }
  for (const [actor, label] of outline) {
    const row = node('div', '');
    renderActor(row, actor, label);
    pending.append(row);
  }
  rail.append(node('strong', '', 'Run steps'), toggle, list, pending);
  const inspector = node('aside', 'wb-result-inspect');
  const detail = node('strong', '');
  const description = node('p', '');
  const code = node('pre', '');
  inspector.append(detail, description, code, raw);
  grid.append(preview, rail, inspector, sourcePane);
  const footer = node('div', 'wb-result-footer');
  const play = action('Replay', () => {
    if (timer) pause();
    else start();
  });
  play.className = 'wb-result-play';
  const track = node('div', 'wb-result-track');
  const count = node('span', '');
  count.setAttribute('role', 'status');
  const prev = control('Previous step', 'previous-event', () =>
    seek(current - 1),
  );
  const next = control('Next step', 'next-event', () => seek(current + 1));
  footer.append(play, track, count, prev, next, latest);
  const failure = node('div', 'wb-result-failure');
  failure.hidden = true;
  const compose = node('div', 'wb-result-compose');
  compose.append(options.composer);
  preview.append(compose);
  panel.append(top, failure, grid, footer, log);
  let loadingExample = false;
  let signature = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let paused = false;
  let automatic: 'available' | 'playing' | 'done' = 'available';
  const takeControl = () => {
    automatic = 'done';
  };
  // A click before the viewport trigger opts out. Once running, reading
  // or inspecting the response should still let the host pause it offscreen.
  panel.addEventListener(
    'click',
    () => {
      if (automatic === 'available') takeControl();
    },
    { capture: true, once: true },
  );

  let current = 0;
  let steps: readonly ResultStep[] = [];
  let turn = 0;
  let recording: ReturnType<typeof store.getSnapshot>['events'] | undefined;
  let turnIds: readonly number[] = [];
  function selectTurn(id: number) {
    // Event offsets change when a capture is replaced or a live turn grows.
    const { events } = store.getSnapshot();
    const start = resultSteps(events, id, lesson, framework)[0]?.index;
    if (start !== undefined) move(start);
  }
  const field = options.composer.querySelector('textarea');
  function draft() {
    return field && !field.readOnly && !field.hidden
      ? {
          text: field.value,
          start: field.selectionStart,
          end: field.selectionEnd,
        }
      : undefined;
  }
  function applyDraft(value: WorkbenchPosition['draft']) {
    if (!field || field.readOnly || field.hidden || !value) return;
    field.value = value.text;
    field.setSelectionRange(value.start, value.end);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function position(mode: 'replay' | 'live'): WorkbenchPosition {
    return {
      pane: pane ?? 'closed',
      ...(mode === 'replay'
        ? { turn, step: current }
        : (workspace.replay?.cursor() ?? { turn: 0, step: 0 })),
      draft: mode === 'live' ? draft() : workspace.draft?.(),
    };
  }
  let pendingReplay: WorkbenchPosition | undefined;
  function restoreReplay(value: WorkbenchPosition) {
    // Equivalent teaching steps can be many raw events apart across renderers.
    if (!turnIds.includes(value.turn)) return false;
    const target = resultSteps(
      store.getSnapshot().events,
      value.turn,
      lesson,
      framework,
      turnIds,
    );
    const step = target[Math.min(value.step, target.length - 1)];
    if (!step) return false;
    move(step.index);
    return true;
  }
  function resume(value: WorkbenchPosition) {
    if (store.getSnapshot().readOnly) restoreReplay(value);
    else pendingReplay = value;
  }
  function follow(mode: 'replay' | 'live') {
    let edited = false;
    panel.addEventListener(
      'input',
      () => {
        edited = true;
      },
      { once: true, signal: controller.signal },
    );
    followWorkspace(
      lesson,
      embedded ? mode : null,
      mode,
      () => position(mode),
      (value) => {
        if (edited || automatic === 'done') return;
        if (mode === 'replay') {
          resume(value);
          // A dormant Live session is created lazily on its first selection.
          if (!embedded && value.draft) workspace.draft = () => value.draft;
        } else {
          applyDraft(value.draft);
          if (value.turn) workspace.replay?.resume(value);
        }
        selectPane(value.pane);
      },
      controller.signal,
    );
  }
  function firstStep() {
    if (pendingReplay) {
      const value = pendingReplay;
      pendingReplay = undefined;
      if (restoreReplay(value)) return;
    }
    // Some captures record setup before the first user message. Keep
    // those frames in the inspector, outside the conversation switcher.
    if (turnIds.length && turn !== turnIds[0]) selectTurn(turnIds[0]);
    else if (steps.length) seek(0);
  }
  let shown = -1;
  let followedTop = 0;
  let scrollInput = 0;
  for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
    content.addEventListener(type, () => scrollInput++, {
      passive: true,
      signal: controller.signal,
    });
  }
  // Only follow plan changes while the reader hasn't scrolled elsewhere.
  // Framework renderers commit the card after the snapshot notification.
  function followPlan(index: number, input: number, retry = true) {
    window.requestAnimationFrame?.(() => {
      // Angular may still show the previous step's list in this frame.
      if (retry && framework === 'Angular') {
        followPlan(index, input, false);
        return;
      }
      // Replacing a tall card can briefly shrink the scroll range. The browser
      // clamps scrollTop downward even when the reader hasn't moved.
      if (
        controller.signal.aborted ||
        shown !== index ||
        !content.clientHeight ||
        input !== scrollInput ||
        content.scrollTop > followedTop + 1
      )
        return;
      const rows = output.querySelectorAll<HTMLElement>(
        '.wb-summary ol > li:last-child',
      );
      const last = Array.from(rows)
        .reverse()
        .find((row) => row.offsetHeight);
      if (!last) {
        if (retry) followPlan(index, input, false);
        return;
      }
      const bounds = content.getBoundingClientRect();
      const row = last.getBoundingClientRect();
      if (row.bottom > bounds.bottom) {
        // Keep the entire response on screen when it fits without the prompt.
        const start = reply.getBoundingClientRect().top - bounds.top - 8;
        content.scrollTop += Math.min(
          row.top - bounds.top,
          Math.max(start, row.bottom - bounds.bottom + 8),
        );
      }
      followedTop = content.scrollTop;
    });
  }
  function syncPlay() {
    play.replaceChildren(
      workbenchIcon(timer ? 'pause' : 'play'),
      timer ? 'Pause' : paused ? 'Resume' : 'Replay',
    );
  }
  // Animate the existing bubble in place, independent of the replay clock.
  function animateSend() {
    if (
      !prompt.textContent ||
      !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches
    )
      return;
    const easing = 'cubic-bezier(.2,.75,.25,1)';
    const message = ask.animate?.(
      [
        { opacity: 0, transform: 'translateY(32px) scale(.98)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 300, easing },
    );
    const response = reply.animate?.(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { delay: 160, duration: 180, easing, fill: 'backwards' },
    );
    return () => {
      message?.cancel();
      response?.cancel();
    };
  }
  let cancelSend: (() => void) | undefined;
  function pause() {
    cancelSend?.();
    cancelSend = undefined;
    if (!timer) return;
    takeControl();
    clearTimeout(timer);
    timer = undefined;
    paused = current < steps.length - 1;
    syncPlay();
    options.playbackChanged();
  }
  function move(index: number) {
    if (
      !store.getSnapshot().readOnly &&
      store.getSnapshot().status === 'loading'
    )
      return;
    options.pausePlayback();
    paused = false;
    store.seek(index);
  }
  function seek(at: number) {
    if (steps[at]) move(steps[at].index);
  }
  function shortcut(
    key: Exclude<WorkbenchShortcut, 'live' | 'toggle-sidebar'>,
  ) {
    takeControl();
    if (key === 'toggle-play') return play.click();
    if (key === 'previous-event') return prev.click();
    if (key === 'next-event') return next.click();
    const id =
      turnIds[turnIds.indexOf(turn) + (key === 'previous-turn' ? -1 : 1)];
    selectTurn(id);
  }
  function start() {
    if (
      timer ||
      !steps.length ||
      (!store.getSnapshot().readOnly &&
        store.getSnapshot().status === 'loading')
    )
      return;
    options.pausePlayback();
    if (!paused || current === steps.length - 1) {
      store.seek(steps[0].index);
      content.scrollTop = 0;
      cancelSend = animateSend();
    }
    paused = false;
    const advance = () => {
      const following = steps[current + 1];
      if (following) store.seek(following.index);
      if (current === steps.length - 1 || !following) pause();
      else timer = setTimeout(advance, 1800);
    };
    timer = setTimeout(advance, 1800);
    syncPlay();
    options.playbackChanged();
  }
  function buildSteps() {
    const buttons = steps.map(({ actor, title }, index) => {
      const item = action('', () => seek(index));
      renderActor(item, actor, title);
      item.setAttribute('aria-label', actor + ' ' + title);
      return item;
    });
    list.replaceChildren(...buttons);
    track.replaceChildren(
      ...steps.map(({ actor, title }, index) => {
        const tick = action('', () => seek(index));
        tick.setAttribute('aria-label', `Step ${index + 1} of ${steps.length}`);
        tick.title = actor + ' · ' + title;
        return tick;
      }),
    );
  }
  function update(fixture = false) {
    const snapshot = store.getSnapshot();
    const { events, readOnly } = snapshot;
    const cursor = snapshot.cursor ?? events.length - 1;
    const streaming = !readOnly && snapshot.status === 'loading';
    const reviewing = !readOnly && snapshot.cursor !== null;
    // Check before this step changes the card or the available height.
    const canFollow =
      shown !== cursor &&
      !streaming &&
      Math.abs(content.scrollTop - followedTop) <= 1;
    const recorded = readOnly || loadingExample;
    // Ignore setup notifications until there is an action worth replaying.
    // Recovery and other promptless flows can have real steps on turn zero.
    const setupSteps =
      extended &&
      !recorded &&
      !reviewing &&
      !streaming &&
      snapshot.frame?.turn === 0
        ? resultSteps(events, 0, lesson, framework, [0])
        : undefined;
    const frame = setupSteps?.length === 0 ? undefined : snapshot.frame;
    state.textContent = loadingExample
      ? 'Loading…'
      : readOnly
        ? 'Recorded'
        : streaming
          ? 'Streaming'
          : reviewing
            ? 'Reviewing'
            : snapshot.status === 'error'
              ? 'Failed'
              : snapshot.status === 'cancelled'
                ? 'Stopped'
                : frame
                  ? 'Complete'
                  : 'Ready';
    state.hidden = readOnly || (!frame && !loadingExample);
    const liveResult =
      !recorded && !reviewing && !streaming && frame?.status === 'complete';
    const proposed =
      liveResult && lesson !== 'first-plan' && store.canAcceptPlan();
    if (proposed) state.textContent = 'Proposed';
    if (!readOnly && snapshot.status === 'paused') state.textContent = 'Paused';
    if (!readOnly && !frame && extended && !streaming && !reviewing)
      state.textContent = 'Ready';
    if (fixture && !readOnly) state.textContent += ' · Test fixture';
    for (const link of links) {
      link.href =
        link.textContent?.toLowerCase() +
        '.html?lesson=' +
        lesson +
        (recorded ? '' : '&mode=live');
      if (link.textContent === framework || streaming)
        link.removeAttribute('href');
      if (streaming && link.textContent !== framework)
        link.setAttribute('aria-disabled', 'true');
      else link.removeAttribute('aria-disabled');
    }
    state.dataset.run = streaming
      ? 'streaming'
      : recorded
        ? 'example'
        : snapshot.status;
    example.setAttribute('aria-pressed', String(recorded));
    live.setAttribute('aria-pressed', String(!recorded));
    example.disabled = streaming;
    output.classList.toggle('is-history', tools && snapshot.cursor !== null);
    compose.hidden =
      localOnly ||
      recorded ||
      reviewing ||
      (lesson === 'javascript-runtime' && !streaming);
    ask.hidden = !frame;
    welcome.hidden =
      recorded ||
      !!snapshot.frame ||
      (extended && !!meta?.host) ||
      lesson === 'decisions' ||
      lesson === 'ui-selection' ||
      lesson === 'javascript-runtime' ||
      lesson === 'local-models';
    reply.hidden = !extended && !frame && !loadingExample;

    panel.classList.toggle('is-idle', !frame);
    panel.classList.toggle('is-running', streaming);
    footer.hidden =
      !frame ||
      streaming ||
      (!readOnly &&
        !reviewing &&
        extended &&
        !frame.turn &&
        lesson !== 'production-recovery');
    latest.hidden = !reviewing;
    toggle.hidden = !frame;
    list.hidden = !frame;
    pending.hidden = !!frame || (localOnly && !recorded);
    if (extended) {
      pending.textContent = recorded
        ? 'Loading steps…'
        : welcome.hidden
          ? lessonPrompts[lesson]
          : 'Steps appear as the run progresses.';
    }
    evidence.hidden = !frame;
    panel.classList.toggle(
      'has-reply',
      !!frame && !recorded && !reviewing && !streaming,
    );
    pendingOperation.hidden = true;
    const label =
      liveResult && lesson !== 'first-plan' ? planLabel(frame, proposed) : '';
    decision.hidden = !label;
    decision.classList.toggle(
      'is-readback',
      !!label && !proposed && frame?.kind !== 'accept',
    );
    decisionLabel.textContent = label;
    activity.hidden = true;
    saved.hidden = true;
    if (!frame) {
      turns.hidden = true;
      if (focus !== 'prompt') options.focusChanged('prompt');
      focus = 'prompt';
      inspected = undefined;
      delete code.dataset.focus;
      syncPane();
      steps = [];
      turnIds = [];
      turn = 0;
      signature = '';
      recording = undefined;
      empty.hidden = !loadingExample;
      empty.textContent = 'Loading example…';
      detail.textContent = extended ? 'Application state' : 'readContext()';
      description.textContent = 'Current browser state';
      raw.hidden = !snapshot.frame;
      code.hidden = recorded;
      if (!recorded) {
        const context =
          tools || extended
            ? snapshot.application
            : workbenchApplicationInput(snapshot.application);
        code.replaceChildren(
          renderWorkbenchCode(JSON.stringify(context, null, 2), 'json'),
        );
      }
      preview.classList.remove('has-change');
      return;
    }
    raw.hidden = false;

    const ids = events === recording ? turnIds : resultTurns(events);
    const activeTurn = frame.turn || ids[0] || 0;
    if (events !== recording || activeTurn !== turn) {
      recording = events;
      turn = activeTurn;
      steps = setupSteps ?? resultSteps(events, turn, lesson, framework, ids);
      if (
        ids.length !== turnIds.length ||
        ids.some((id, i) => id !== turnIds[i])
      ) {
        turnIds = ids;
        turns.replaceChildren(
          ...turnIds.map((id) => {
            const button = action('', () => selectTurn(id));
            const prefix = lesson === 'javascript-runtime' ? 'Run ' : 'Turn ';
            button.append(node('span', '', prefix), String(id));
            button.setAttribute('aria-label', id ? prefix + id : 'Setup');
            return button;
          }),
        );
      }
      turns.hidden = streaming || turnIds.length < 2;
      turnIds.forEach((id, i) =>
        turns.children[i].setAttribute('aria-pressed', String(id === turn)),
      );
      const key = JSON.stringify(steps.map((step) => [step.actor, step.title]));
      if (signature !== key) {
        signature = key;
        buildSteps();
      }
    }
    current = Math.max(
      0,
      steps.filter((item) => item.index <= cursor).length - 1,
    );
    const step = steps[current];
    if (!step) return;
    if (focus !== step.focus) {
      focus = step.focus;
      options.focusChanged(focus);
      syncPane();
    }
    if (shown !== cursor) {
      const review = !streaming && (readOnly || reviewing);
      const hasSteps = !!frame.props?.steps?.length;
      if (
        (review && current && (hasSteps || frame.kind === 'accept')) ||
        (liveResult && frame.kind === 'complete' && hasSteps)
      ) {
        if (canFollow) followPlan(cursor, scrollInput);
      } else if (review) {
        followedTop = 0;
        content.scrollTop = 0;
      } else if (streaming && !content.scrollTop) {
        followedTop = 0;
      }
      if (review) code.scrollTop = 0;
      comparison.hidden = true;
      compare.setAttribute('aria-expanded', 'false');
      shown = cursor;
    }
    if (extended) {
      const user = frame.messages
        .filter((message) => message.role === 'user')
        .at(-1);
      ask.hidden = !frame.turn || !user || lesson === 'javascript-runtime';
      prompt.textContent = ask.hidden ? '' : (user?.content ?? '');
      empty.hidden = true;
      compare.hidden = comparison.hidden = reference.hidden = true;
      hint.hidden = false;
      hint.textContent = step.explanation;
      if (frame.kind === 'request' && !frame.release && current === 0) {
        const operations = {
          'tool-grouping': [
            'Checking three orders',
            'Order #1041',
            'Order #1042',
            'Order #1043',
          ],
          subagents: [
            'Checking the returns policy',
            'Return window',
            'Receipt requirement',
          ],
          'http-retries': ['Attempt 1', 'Waiting for a response'],
        };
        const labels =
          lesson === 'tool-grouping' ||
          lesson === 'subagents' ||
          lesson === 'http-retries'
            ? operations[lesson]
            : undefined;
        if (labels) {
          pendingOperation.hidden = false;
          pendingOperation.replaceChildren(
            node('strong', '', labels[0]),
            ...labels.slice(1).map((label) => node('span', '', label)),
          );
        }
      }
      detail.textContent =
        step.actor + ' · ' + (step.detail?.label ?? step.title);
      description.textContent = step.explanation;
      evidence.classList.add('is-description');
      evidence.classList.toggle(
        'is-recovery',
        lesson === 'debugging' && focus === 'error',
      );
      // The read-only renderer already displays plan fields and state facts.
      const summary = step.detail?.summary;
      if (
        summary &&
        (reviewing ||
          (readOnly &&
            frame.kind !== 'accept' &&
            step.focus !== 'accept' &&
            summary !== frame.props?.title &&
            summary !== frame.uiComponent &&
            summary !== frame.localModel?.state &&
            !(frame.production && step.focus === 'restore')))
      ) {
        saved.hidden = false;
        saved.textContent = summary;
      }
    } else {
      if (
        tools &&
        snapshot.cursor !== null &&
        frame.application.plan &&
        !(
          frame.status === 'complete' &&
          frame.props?.title &&
          frame.props.steps?.length
        )
      ) {
        saved.hidden = false;
        saved.textContent =
          'Saved plan · Revision ' + frame.application.revision;
      }
      const original = frame.application.plan?.steps[1];
      const updated = frame.props?.steps?.[1];
      const changed =
        frame.application.plan?.steps[0] === frame.props?.steps?.[0] &&
        !!original &&
        !!updated &&
        original !== updated &&
        frame.status === 'complete';
      preview.classList.toggle('has-change', changed);
      if (recorded || reviewing) compare.textContent = 'Compare with turn 1';
      const compareInRow = changed && !decision.hidden;
      decisionLabel.hidden = compareInRow;
      const destination = compareInRow ? decision : evidence;
      if (compare.parentElement !== destination)
        destination.insertBefore(compare, compareInRow ? null : comparison);
      compare.hidden = !changed;
      comparison.textContent = changed ? original : '';
      reference.hidden = !frame.citation;
      reference.textContent = frame.citation
        ? 'Reference ' + frame.citation.number + ' · ' + frame.citation.url
        : '';
      hint.hidden = changed || !!frame.citation;

      hint.textContent =
        tools && updated && frame.status === 'loading'
          ? 'Proposed step 2 · ' + updated
          : step.explanation;
      prompt.textContent =
        frame.messages.filter((item) => item.role === 'user').at(-1)?.content ??
        '';
      empty.hidden = tools
        ? !!frame.application.plan ||
          (frame.status === 'complete' && !!frame.props?.title)
        : !!frame.json;
      empty.textContent = tools ? 'No saved plan yet' : 'Waiting for Markdown';
      if (tools && !empty.hidden && (readOnly || reviewing)) {
        const tool =
          focus === 'call' || focus === 'handler' || focus === 'continuation';
        if (tool || focus === 'component' || focus === 'schema') {
          activity.hidden = false;
          empty.hidden = true;
          operation.textContent = tool ? 'readContext()' : 'SummaryCard';
          status.textContent =
            focus === 'call'
              ? 'Requested'
              : tool
                ? 'Revision ' + frame.application.revision + ' · No saved plan'
                : focus === 'component'
                  ? 'Streaming'
                  : (frame.props?.title ?? 'Props parsed');
        }
      }
      evidence.classList.toggle(
        'is-description',
        !hint.hidden &&
          hint.textContent === step.explanation &&
          frame.kind !== 'accept',
      );
      if (!readOnly && snapshot.cursor === null) {
        empty.hidden = tools
          ? !!frame.props?.title || frame.status === 'error'
          : !!frame.json ||
            frame.status === 'error' ||
            frame.status === 'cancelled';
        empty.textContent =
          frame.status === 'cancelled'
            ? 'Generation stopped.'
            : tools
              ? 'Waiting for the plan…'
              : 'Waiting for Markdown…';
        if (changed) compare.textContent = 'Compare with saved plan';
        if (frame.kind === 'accept')
          hint.textContent =
            'Saved in the browser. The next turn can read this plan.';
      }
      detail.textContent = tools
        ? frame.kind === 'event' && frame.json
          ? 'Streaming JSON'
          : frame.props
            ? 'SummaryCard props'
            : frame.kind === 'request'
              ? 'Request message'
              : 'Event payload'
        : focus === 'cancel'
          ? 'Partial Markdown'
          : showsMarkdown(tools, focus)
            ? 'Markdown'
            : 'Event payload';
      description.textContent = step.explanation;
      detail.textContent = step.actor + ' · ' + detail.textContent;
    }
    showCode();
    Array.from(list.children).forEach((el, i) => {
      el.setAttribute('aria-pressed', String(i === current));
      (el as HTMLButtonElement).disabled = streaming;
    });
    if (!rail.hidden && !streaming && rail.scrollHeight > rail.clientHeight) {
      const active = list.children[current]?.getBoundingClientRect();
      const bounds = rail.getBoundingClientRect();
      if (active && active.bottom > bounds.bottom)
        rail.scrollTop += active.bottom - bounds.bottom;
      else if (active && active.top < bounds.top)
        rail.scrollTop += active.top - bounds.top;
    }
    Array.from(track.children).forEach((el, i) => {
      el.setAttribute('aria-current', i === current ? 'step' : 'false');
      el.classList.toggle('is-filled', i < current);
    });
    count.textContent = `Step ${current + 1} of ${steps.length}`;
    prev.disabled = current === 0;
    next.disabled = current === steps.length - 1;
    syncPlay();
  }
  // Load only the standalone example. Embedded recordings come from the parent
  // after its origin, lesson and framework handshake.
  async function load() {
    loadingExample = true;
    example.disabled = true;
    failure.hidden = true;
    update();
    try {
      const response = await fetch(
        '/captures/' + lesson + '-' + sdk + '.json',
        { signal: controller.signal },
      );
      const capture = response.ok
        ? parseWorkbenchCapture(await response.json())
        : null;
      if (
        !capture?.events.length ||
        capture.lesson !== lesson ||
        capture.framework !== sdk
      )
        throw new Error('Invalid recording');
      if (controller.signal.aborted || store.getSnapshot().events.length)
        return;
      loadingExample = false;
      store.load(capture.events);
      firstStep();
    } catch {
      if (!controller.signal.aborted && !store.getSnapshot().events.length) {
        loadingExample = false;
        failure.setAttribute('role', 'alert');
        failure.hidden = false;
        failure.replaceChildren(
          'Recording unavailable. ',
          action('Retry', () => void load()),
        );
        update();
      }
    }
  }
  return {
    panel,
    sdkSwitch,
    output,
    connect(value: LessonWorkspace, example: boolean) {
      workspace = value;
      if (example)
        workspace.replay = { cursor: () => ({ turn, step: current }), resume };
      else {
        if (!workspace.liveId) applyDraft(workspace.draft?.());
        workspace.draft = draft;
      }
      // A single source browser follows the active conversation, preserving
      // its selected file, scroll position and in-flight request.
      workspace.source ??= ownSource;
      const shared = workspace.source.pane;
      if (shared.parentElement !== grid) {
        if (sourcePane.parentElement === grid) sourcePane.remove();
        grid.append(shared);
      }
      selectPane(workspace.pane ?? pane);
    },
    update,
    pause,
    shortcut,
    load,
    firstStep,
    follow,
    /** Bind a docs link to the resolved step without switching the active pane. */
    linkSource(snippet: WorkbenchSourceSnippet) {
      (workspace.source ?? ownSource).linkSnippet(focus, snippet);
    },
    showSource(open: boolean, snippet?: WorkbenchSourceSnippet) {
      if (open) {
        selectPane('source');
        if (snippet) (workspace.source ?? ownSource).openSnippet(snippet);
      } else if (pane === 'source') selectPane('closed');
    },
    eventsVisible: () => !log.hidden,
    isPlaying: () => !!timer,
    autoplay(active: boolean) {
      if (!active) {
        if (automatic === 'playing') pause();
        takeControl();
        return;
      }
      if (
        automatic !== 'available' ||
        timer ||
        !store.getSnapshot().readOnly ||
        turn !== turnIds[0] ||
        current !== 0 ||
        pane !== 'closed'
      )
        return;
      automatic = 'playing';
      start();
    },
    dispose: () => {
      pause();
      controller.abort();
    },
  };
}
