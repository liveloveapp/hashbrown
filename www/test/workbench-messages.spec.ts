// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from 'vitest';
import {
  createWorkbenchStore,
  type WorkbenchStore,
} from '../examples/quickstart/runtime/workbench';
import { createWorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { createWorkbenchLayoutStore } from '../examples/quickstart/runtime/workbench-layout';
import {
  isAllowedParentOrigin,
  parseWorkbenchParentMessage,
} from '../examples/quickstart/runtime/workbench-messages';
import { WORKBENCH_DOCS_ORIGINS } from '../examples/quickstart/runtime/workbench-origins';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

const docsOrigin = 'https://hashbrown.dev';

function recordedCapture({ settled = true } = {}) {
  const store = createWorkbenchStore();
  store.send('Plan a demo');
  store.record('request', { requestId: 'r1' });
  store.parsed({
    ui: [{ SummaryCard: { props: { title: 'Demo', steps: ['Outline'] } } }],
  });
  if (settled) store.settle('complete', 'stop');
  return {
    ...createWorkbenchCapture(store.getSnapshot(), {
      lesson: 'tools',
      framework: 'react',
      recordedAt: '2026-10-28T00:00:00.000Z',
    }),
    commit: '0123456789abcdef',
  };
}

function mountReplay(
  store: WorkbenchStore = createWorkbenchStore(),
  embed: 'replay' | 'live' = 'replay',
) {
  const post = vi
    .spyOn(window, 'postMessage')
    .mockImplementation(() => undefined);
  const host = document.createElement('div');
  document.body.append(host);
  const send = vi.fn();
  const mounted = mountWorkbench(
    host,
    store,
    {
      framework: 'React',
      lesson: {
        id: 'tools',
        title: 'Tools',
        format: 'ui',
        inspector: 'Requests',
      },
      send,
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { layout: createWorkbenchLayoutStore(), embed },
  );
  onTestFinished(() => {
    mounted.dispose();
    host.remove();
    post.mockRestore();
  });
  return { host, store, post, send, dispose: mounted.dispose };
}

function fromParent(
  data: unknown,
  origin = docsOrigin,
  source: MessageEventSource | null = window,
) {
  window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
}

function load(capture: unknown = recordedCapture()) {
  fromParent({ type: 'hb-workbench:load', version: 1, capture });
}

test('posts ready on mount and ignores messages from foreign origins', () => {
  const { host, post } = mountReplay();

  fromParent(
    { type: 'hb-workbench:load', version: 1, capture: recordedCapture() },
    'https://evil.com',
  );

  expect(post.mock.calls).toEqual([
    [
      {
        type: 'hb-workbench:ready',
        inlineSource: true,
        integratedViews: true,
        version: 1,
        mode: 'replay',
        lesson: 'tools',
        framework: 'react',
      },
      '*',
    ],
  ]);
  expect(host.textContent).toContain('Waiting for recording');
});

test('loads a matching capture and reports its milestone ids', () => {
  const { host, store, post } = mountReplay();
  post.mockClear();

  fromParent({
    type: 'hb-workbench:load',
    version: 1,
    capture: recordedCapture(),
  });

  expect(store.getSnapshot().readOnly).toBe(true);
  expect(host.textContent).toContain('0123456');
  expect(host.querySelector<HTMLElement>('.wb-composer')?.hidden).toBe(true);
  expect(post).toHaveBeenCalledWith(
    {
      type: 'hb-workbench:loaded',
      version: 1,
      milestones: [
        { id: 'prompt-1', label: 'Prompt' },
        { id: 'request-1', label: 'Request' },
        { id: 'parsed-output-1', label: 'Parsed output' },
        { id: 'complete-1', label: 'Complete' },
      ],
      commit: '0123456789abcdef',
    },
    docsOrigin,
  );
  expect(new Set(post.mock.calls.map(([, origin]) => origin))).toEqual(
    new Set([docsOrigin]),
  );
});

test('rejects a capture for another lesson or version', () => {
  const { host, store, post } = mountReplay();
  post.mockClear();

  fromParent({
    type: 'hb-workbench:load',
    version: 1,
    capture: { ...recordedCapture(), lesson: 'generative-ui' },
  });
  fromParent({
    type: 'hb-workbench:load',
    version: 1,
    capture: { ...recordedCapture(), version: 2 },
  });
  fromParent({ type: 'hb-workbench:load', version: 1, capture: { bad: 1 } });

  expect(post.mock.calls).toEqual([
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'lesson' },
      docsOrigin,
    ],
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'version' },
      docsOrigin,
    ],
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'malformed' },
      docsOrigin,
    ],
  ]);
  expect(store.getSnapshot().readOnly).toBe(false);
  expect(host.textContent).toContain('Waiting for recording');
});

test('seek moves the replay to the named milestone and reports state', () => {
  const { store, post } = mountReplay();
  fromParent({
    type: 'hb-workbench:load',
    version: 1,
    capture: recordedCapture(),
  });
  post.mockClear();

  fromParent({
    type: 'hb-workbench:seek',
    version: 1,
    milestone: 'complete-1',
  });
  const cursor = store.getSnapshot().cursor;
  fromParent({ type: 'hb-workbench:seek', version: 1, milestone: 'missing-9' });

  expect(cursor).toBe(store.getSnapshot().events.length - 1);
  expect(store.getSnapshot().cursor).toBe(cursor);
  expect(post.mock.calls).toEqual([
    [
      {
        type: 'hb-workbench:state',
        version: 1,
        mode: 'replay',
        milestone: 'complete-1',
        playing: false,
      },
      docsOrigin,
    ],
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'milestone' },
      docsOrigin,
    ],
  ]);
});

test('recorded milestones win over computed ones for loaded, seek and state', () => {
  const { store, post } = mountReplay();
  const capture = {
    ...recordedCapture(),
    milestones: [
      { id: 'asked-1', index: 0, label: 'Asked' },
      { id: 'answered-1', index: 2, label: 'Answered' },
    ],
  };
  post.mockClear();

  load(capture);
  fromParent({
    type: 'hb-workbench:seek',
    version: 1,
    milestone: 'answered-1',
  });
  const cursor = store.getSnapshot().cursor;
  fromParent({ type: 'hb-workbench:seek', version: 1, milestone: 'request-1' });

  expect(cursor).toBe(2);
  expect(store.getSnapshot().cursor).toBe(2);
  expect(post.mock.calls).toEqual([
    [
      {
        type: 'hb-workbench:loaded',
        version: 1,
        milestones: [
          { id: 'asked-1', label: 'Asked' },
          { id: 'answered-1', label: 'Answered' },
        ],
        commit: '0123456789abcdef',
      },
      docsOrigin,
    ],
    [
      {
        type: 'hb-workbench:state',
        version: 1,
        mode: 'replay',
        milestone: 'answered-1',
        playing: false,
      },
      docsOrigin,
    ],
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'milestone' },
      docsOrigin,
    ],
  ]);
});

test('isAllowedParentOrigin accepts docs, previews and localhost only', () => {
  const accepted = [
    'https://hashbrown.dev',
    'https://www.hashbrown.dev',
    'https://hashbrown-www-abc-blovedev.vercel.app',
    'http://localhost:3000',
  ];
  const rejected = [
    'https://evil.com',
    'https://a.b.vercel.app',
    'http://hashbrown.dev',
    'https://vercel.app',
    'https://hashbrown.dev.evil.com',
    'http://localhost',
    'https://localhost:3000',
    'http://127.0.0.1:3000',
    'null',
  ];

  const results = [...accepted, ...rejected].map(isAllowedParentOrigin);

  expect(results).toEqual([
    ...accepted.map(() => true),
    ...rejected.map(() => false),
  ]);
});

test('every docs origin in the shared list is accepted', () => {
  const examples = WORKBENCH_DOCS_ORIGINS.map((source) =>
    source.replace('*.', 'preview-1.').replace(':*', ':4200'),
  );

  const results = examples.map(isAllowedParentOrigin);

  expect(examples).toEqual([
    'https://hashbrown.dev',
    'https://www.hashbrown.dev',
    'https://preview-1.vercel.app',
    'http://localhost:4200',
  ]);
  expect(results).toEqual(examples.map(() => true));
});

test('a live workbench ignores load, seek and play and posts nothing', () => {
  const { store, post } = mountReplay(createWorkbenchStore(), 'live');
  post.mockClear();

  load();
  fromParent({ type: 'hb-workbench:seek', version: 1, milestone: 'prompt-1' });
  fromParent({ type: 'hb-workbench:play', version: 1 });

  expect(post).not.toHaveBeenCalled();
  expect(store.getSnapshot().readOnly).toBe(false);
  expect(store.getSnapshot().events).toEqual([]);
});

test('play reports each step and the stop at the end of the recording', () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { post } = mountReplay();
  fromParent({
    type: 'hb-workbench:load',
    version: 1,
    capture: recordedCapture(),
  });
  post.mockClear();

  fromParent({ type: 'hb-workbench:play', version: 1 });
  vi.runAllTimers();

  const states = post.mock.calls.map(([message]) => message);
  expect(states.at(0)).toMatchObject({
    milestone: 'parsed-output-1',
    playing: true,
  });
  expect(states.at(-1)).toEqual({
    type: 'hb-workbench:state',
    version: 1,
    mode: 'replay',
    milestone: 'complete-1',
    playing: false,
  });
});

test('ignores allowed-origin messages that do not come from the parent window', () => {
  const { host, store, post } = mountReplay();
  const other = document.createElement('iframe');
  document.body.append(other);
  onTestFinished(() => other.remove());
  post.mockClear();

  const capture = recordedCapture();
  fromParent(
    { type: 'hb-workbench:load', version: 1, capture },
    docsOrigin,
    null,
  );
  fromParent(
    { type: 'hb-workbench:load', version: 1, capture },
    docsOrigin,
    other.contentWindow,
  );

  expect(post).not.toHaveBeenCalled();
  expect(store.getSnapshot().readOnly).toBe(false);
  expect(host.textContent).toContain('Waiting for recording');
});

test('rejects a capture the store refuses to load and keeps waiting', () => {
  const { host, store, post } = mountReplay();
  post.mockClear();

  load({ ...recordedCapture(), events: [] });

  expect(post.mock.calls).toEqual([
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'malformed' },
      docsOrigin,
    ],
  ]);
  expect(store.getSnapshot().readOnly).toBe(false);
  expect(host.textContent).toContain('Waiting for recording');
  expect(host.textContent).not.toContain('Recorded');
});

test('play from the end of the recording reports the first milestone', () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, store, post } = mountReplay();
  load();
  store.seek(store.getSnapshot().events.length - 1);
  post.mockClear();

  host.querySelector<HTMLButtonElement>('.wb-play')?.click();

  expect(post.mock.calls[0]?.[0]).toEqual({
    type: 'hb-workbench:state',
    version: 1,
    mode: 'replay',
    milestone: 'prompt-1',
    playing: true,
  });
});

test('a capture without a commit shows Recorded in the status', () => {
  const { host } = mountReplay();

  load({ ...recordedCapture(), commit: null });

  expect(host.textContent).toContain('Recorded');
  expect(host.textContent).not.toContain('Recorded at');
});

test('a capture that ended loading still plays, seeks and shows its commit', () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, store } = mountReplay();
  const capture = recordedCapture({ settled: false });

  load(capture);
  const play = host.querySelector<HTMLButtonElement>('.wb-play');
  const disabled = play?.disabled;
  fromParent({
    type: 'hb-workbench:seek',
    version: 1,
    milestone: 'request-1',
  });
  const sought = store.getSnapshot().cursor;
  fromParent({ type: 'hb-workbench:play', version: 1 });

  expect(capture.events.at(-1)?.status).toBe('loading');
  expect(host.textContent).toContain('0123456');
  expect(disabled).toBe(false);
  expect(sought).toBe(1);
  expect(play?.getAttribute('aria-label')).toBe('Pause');
});

test('a load with another message version is rejected as a version mismatch', () => {
  const { store, post } = mountReplay();
  post.mockClear();

  fromParent({
    type: 'hb-workbench:load',
    version: 2,
    capture: recordedCapture(),
  });

  expect(post.mock.calls).toEqual([
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'version' },
      docsOrigin,
    ],
  ]);
  expect(store.getSnapshot().readOnly).toBe(false);
});

test('a disposed workbench ignores parent messages', () => {
  const { store, post, dispose } = mountReplay();
  dispose();
  post.mockClear();

  load();

  expect(post).not.toHaveBeenCalled();
  expect(store.getSnapshot().readOnly).toBe(false);
});

test('a loaded replay never sends, even through an un-hidden composer', () => {
  const { host, send } = mountReplay();
  load();
  const form = host.querySelector<HTMLFormElement>('.wb-composer');
  const prompt = host.querySelector<HTMLTextAreaElement>(
    '.wb-composer textarea',
  );

  if (form) form.hidden = false;
  if (prompt) prompt.value = 'Spend a request';
  form?.requestSubmit();
  host.querySelector<HTMLButtonElement>('[data-send]')?.click();

  expect(prompt?.value).toBe('Spend a request');
  expect(send).not.toHaveBeenCalled();
});

test('the composer refuses a read-only snapshot even without a cursor', () => {
  const store = createWorkbenchStore();
  const getSnapshot = store.getSnapshot;
  vi.spyOn(store, 'getSnapshot').mockImplementation(() => {
    const snapshot = getSnapshot();
    return snapshot.readOnly ? { ...snapshot, cursor: null } : snapshot;
  });
  const { host, send } = mountReplay(store);
  load();
  const form = host.querySelector<HTMLFormElement>('.wb-composer');

  if (form) form.hidden = false;
  form?.requestSubmit();

  expect(send).not.toHaveBeenCalled();
});

test('a load whose render throws is rejected once as malformed', () => {
  const store = createWorkbenchStore();
  vi.spyOn(store, 'load').mockImplementation(() => {
    throw new Error('render failed');
  });
  const { host, post } = mountReplay(store);
  post.mockClear();

  load();

  expect(post.mock.calls).toEqual([
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'malformed' },
      docsOrigin,
    ],
  ]);
  expect(host.textContent).not.toContain('Recorded');
});

test('a capture recorded in another framework is rejected as a lesson mismatch', () => {
  const { store, post } = mountReplay();
  post.mockClear();

  load({ ...recordedCapture(), framework: 'angular' });

  expect(post.mock.calls).toEqual([
    [
      { type: 'hb-workbench:rejected', version: 1, reason: 'lesson' },
      docsOrigin,
    ],
  ]);
  expect(store.getSnapshot().readOnly).toBe(false);
});

test('a capture load starts at the first teaching point and posts its source location', async () => {
  const { post } = mountReplay();
  post.mockClear();

  load();
  await Promise.resolve();

  expect(
    post.mock.calls.filter(
      ([message]) => message.type === 'hb-workbench:focus',
    ),
  ).toEqual([
    [{ type: 'hb-workbench:focus', version: 1, focus: 'schema' }, docsOrigin],
  ]);
});

test('viewport autoplay runs the guided player once and never starts the raw clock', () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const { host, send } = mountReplay();
  const start = { type: 'hb-workbench:autoplay', version: 1, active: true };
  load();

  fromParent(start);
  const play = host.querySelector('.wb-result-play');
  const started = play?.textContent;
  fromParent({ ...start, active: false });
  fromParent(start);
  vi.advanceTimersByTime(5000);

  expect(started).toBe('Pause');
  expect(play?.textContent).toBe('Resume');
  expect(host.querySelector('.wb-play')?.getAttribute('aria-label')).toBe(
    'Play',
  );
  expect(send).not.toHaveBeenCalled();
});

test('autoplay respects a manual choice made while scrolling and ignores malformed requests', () => {
  const { host } = mountReplay();
  load();
  const start = { type: 'hb-workbench:autoplay', version: 1, active: true };

  fromParent({ ...start, active: 'yes' });
  fromParent(start, 'https://untrusted.example');
  host.querySelector<HTMLButtonElement>('.wb-result-views button')?.click();
  fromParent(start);

  expect(host.querySelector('.wb-result-play')?.textContent).toBe('Replay');
});

test('autoplay cannot pause playback that the reader resumed', () => {
  const { host } = mountReplay();
  const start = { type: 'hb-workbench:autoplay', version: 1, active: true };
  load();

  fromParent(start);
  const play = host.querySelector<HTMLButtonElement>('.wb-result-play');
  play?.click();
  play?.click();
  fromParent({ ...start, active: false });

  expect(play?.textContent).toBe('Pause');
});

test('reading the prompt during autoplay still pauses the recording off screen', () => {
  const { host } = mountReplay();
  const start = { type: 'hb-workbench:autoplay', version: 1, active: true };
  load();

  fromParent(start);
  host.querySelector<HTMLElement>('.wb-result-prompt')?.click();
  fromParent({ ...start, active: false });

  expect(host.querySelector('.wb-result-play')?.textContent).toBe('Resume');
});

test('a second play message cannot start the raw clock during guided autoplay', () => {
  const { host } = mountReplay();
  load();

  fromParent({ type: 'hb-workbench:autoplay', version: 1, active: true });
  fromParent({ type: 'hb-workbench:play', version: 1 });

  expect(host.querySelector('.wb-result-play')?.textContent).toBe('Pause');
  expect(host.querySelector('.wb-play')?.getAttribute('aria-label')).toBe(
    'Play',
  );
});

test('guided replay skips setup before the first conversation and retains raw setup events', () => {
  const { host, store } = mountReplay();
  const capture = recordedCapture();
  const setup = { ...capture.events[0], sequence: 0, turn: 0, messages: [] };

  load({ ...capture, events: [setup, ...capture.events] });

  expect(store.getSnapshot().events[0]).toEqual(setup);
  expect(store.getSnapshot().frame?.turn).toBe(1);
  expect(host.querySelector('[aria-label="Turn 0"]')).toBeNull();
});

test('a live embed only reports busy transitions to the site, never its draft', () => {
  const { store, post } = mountReplay(createWorkbenchStore(), 'live');
  fromParent({ type: 'hb-workbench:measure', version: 1 });
  post.mockClear();

  store.send('Private prompt');
  store.record('request', { requestId: 'r1' });
  store.settle('complete', 'stop');

  expect(post.mock.calls).toEqual([
    [{ type: 'hb-workbench:busy', version: 1, busy: true }, docsOrigin],
    [{ type: 'hb-workbench:busy', version: 1, busy: false }, docsOrigin],
  ]);
});

test('seek accepts a linked snippet and rejects invalid line ranges before moving the cursor', () => {
  const { store } = mountReplay();
  load();
  const initial = store.getSnapshot().cursor;
  const seek = {
    type: 'hb-workbench:seek',
    version: 1,
    milestone: 'complete-1',
    snippet: { path: 'test.ts', start: 3, end: 5 },
  };

  const parsed = parseWorkbenchParentMessage(seek);
  fromParent({ ...seek, snippet: { ...seek.snippet, end: 2 } });

  expect(parsed).toEqual(seek);
  expect(store.getSnapshot().cursor).toBe(initial);
});
