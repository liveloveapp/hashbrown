// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import {
  canAcceptSummary,
  mountWorkbench,
} from '../examples/quickstart/runtime/workbench-view';

const plan = { title: 'Returns', steps: ['Check receipt', 'Issue refund'] };
const proposals = [
  'generative-ui',
  'structured-output',
  'streaming',
  'schemas',
  'debugging',
  'request-transformation',
  'ui-kits',
  'ui-chatbot',
  'tools',
] as const;

function player(
  id: (typeof proposals)[number] | 'first-plan',
  framework: 'React' | 'Angular',
) {
  const host = document.createElement('div');
  document.body.append(host);
  const lesson = getWorkbenchLesson('?lesson=' + id);
  const store = createWorkbenchStore(lesson.format, {
    uiLesson: id === 'ui-kits' || id === 'ui-chatbot' ? id : undefined,
  });
  const shell = mountWorkbench(
    host,
    store,
    {
      framework,
      lesson,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { embed: 'live' },
  );
  onTestFinished(() => {
    shell.dispose();
    host.remove();
  });
  const result = host.querySelector('.wb-results');
  if (!result) throw new Error('Expected a mounted workbench');
  const state = () => result.querySelector('.wb-recorded')?.textContent;
  const label = () =>
    result.querySelector('.wb-result-decision:not([hidden]) > span')
      ?.textContent;
  function complete(component = 'SummaryCard', value = plan, reason = 'stop') {
    const data =
      lesson.format === 'structured'
        ? value
        : { ui: [{ [component]: { props: value } }] };
    store.send('Check this plan');
    store.record('event', {
      type: 'TEXT_MESSAGE_CONTENT',
      messageId: 'answer',
      delta: JSON.stringify(data),
    });
    store.parsed(data);
    store.settle('complete', reason);
  }
  return { store, label, state, complete, result };
}

for (const framework of ['React', 'Angular'] as const) {
  test.each(['tools', 'ui-kits', 'structured-output'] as const)(
    framework +
      ' %s reads back the saved plan without offering a duplicate revision',
    (id) => {
      const { store, label, state, complete } = player(id, framework);
      complete();
      store.accept(plan);
      const copy = { ...plan, steps: [...plan.steps] };

      complete('SummaryCard', copy);
      const snapshot = store.getSnapshot();
      const origin = { turn: snapshot.turn, revision: 1 };

      expect([state(), label()]).toEqual([
        'Complete',
        'Saved plan · Revision 1',
      ]);
      expect(canAcceptSummary(snapshot, origin, copy, false)).toBe(false);
      expect(store.canAcceptPlan()).toBe(false);
      expect(store.accept(copy)).toBe(false);
      expect(store.getSnapshot().application.revision).toBe(1);

      const edit = { ...copy, steps: [...copy.steps].reverse() };
      complete('SummaryCard', edit);
      expect(label()).toBe('Proposed update');
      expect(store.accept(edit)).toBe(true);
      expect(store.getSnapshot().application.revision).toBe(2);
    },
  );

  test.each(proposals)(
    framework + ' %s distinguishes proposal, acceptance and historical review',
    (id) => {
      const { store, label, state, complete } = player(id, framework);

      complete();
      const proposed = [state(), label()];
      store.accept(plan);
      const accepted = [state(), label()];
      store.seek(store.getSnapshot().events.length - 2);

      expect(proposed).toEqual(['Proposed', 'Proposed plan']);
      expect(accepted).toEqual(['Complete', 'Saved · Revision 1']);
      expect([state(), label()]).toEqual(['Reviewing', undefined]);
    },
  );

  test(
    framework +
      ' labels a read-only PlanReading with the matching saved revision only',
    () => {
      const { store, label, state, complete, result } = player(
        'ui-chatbot',
        framework,
      );
      complete();
      store.accept(plan);

      complete('PlanReading');
      const reading = [
        state(),
        label(),
        result.querySelector('.wb-result-list')?.textContent,
      ];
      complete('PlanReading', { ...plan, steps: ['Different', plan.steps[1]] });

      expect(reading).toEqual([
        'Complete',
        'Saved plan · Revision 1',
        expect.stringContaining('Displays the saved plan'),
      ]);
      expect(label()).toBe('Read-only report');
      expect(
        result.querySelector('.wb-result-list')?.textContent,
      ).not.toContain('Displays the saved plan');
      expect(store.getSnapshot().application).toMatchObject({
        plan,
        revision: 1,
      });
    },
  );

  test(
    framework + ' a revision stays proposed until the user accepts it',
    () => {
      const { store, label, state, complete } = player('ui-kits', framework);
      complete();
      store.accept(plan);
      const update = { ...plan, steps: [plan.steps[0], 'Refund'] };

      complete('StepsCard', update);
      const proposal = [state(), label()];
      store.accept(update);

      expect(proposal).toEqual(['Proposed', 'Proposed update']);
      expect(label()).toBe('Saved · Revision 2');
    },
  );
}

test('a preview, incomplete plan or truncated run never claims to be a proposal', () => {
  const preview = player('first-plan', 'React');
  const partial = player('structured-output', 'Angular');
  const truncated = player('generative-ui', 'React');

  preview.complete();
  partial.complete('SummaryCard', { ...plan, steps: ['Only one step'] });
  truncated.complete('SummaryCard', plan, 'length');

  for (const item of [preview, partial, truncated]) {
    expect(item.state()).not.toBe('Proposed');
    expect(item.label()).toBeUndefined();
  }
});

function planPlayer(framework: 'React' | 'Angular') {
  const { result, complete, store } = player('ui-chatbot', framework);
  const content = result.querySelector<HTMLElement>('.wb-result-content');
  const output = result.querySelector('.wb-result-output');
  const card = document.createElement('article');
  card.className = 'wb-summary';
  card.innerHTML = '<ol><li>Check receipt</li><li>Issue refund</li></ol>';
  const item = card.querySelector('li:last-child');
  if (!content || !output || !item) throw new Error('Missing plan elements');
  Object.defineProperty(content, 'clientHeight', { value: 120 });
  vi.spyOn(content, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 240, 120),
  );
  Object.defineProperty(item, 'offsetHeight', { value: 45 });
  vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 145, 240, 45),
  );
  return { content, complete, store, item, render: () => output.append(card) };
}

const paint = () => new Promise(requestAnimationFrame);

test('the live player reveals the last plan item without moving a reader who scrolled', async () => {
  const { content, complete, store, render } = planPlayer('React');
  render();

  complete();
  await paint();
  const follow = content.scrollTop;
  store.accept(plan);
  await paint();
  content.scrollTop = 12;
  complete('PlanReading');
  await paint();

  expect(follow).toBeGreaterThanOrEqual(70);
  expect(content.scrollTop).toBe(12);
});

test('the player follows Angular when the plan first renders after the first frame', async () => {
  const { content, complete, render } = planPlayer('Angular');

  complete();
  await paint();
  render();
  await paint();

  expect(content.scrollTop).toBeGreaterThanOrEqual(70);
});

test('a delayed plan never moves a reader who scrolled between frames', async () => {
  const { content, complete, render } = planPlayer('Angular');

  complete();
  await paint();
  render();
  content.scrollTop = 12;
  await paint();

  expect(content.scrollTop).toBe(12);
});

test('a shorter intermediate card can clamp the scroll position before the next plan paints', async () => {
  const { content, complete, render } = planPlayer('Angular');
  render();
  complete();
  await paint();
  await paint();

  complete('PlanReading');
  content.scrollTop = 0;
  await paint();
  await paint();

  expect(content.scrollTop).toBeGreaterThanOrEqual(70);
});

test('an existing Angular list can gain another row after the first frame', async () => {
  const { content, complete, render, item } = planPlayer('Angular');
  render();
  vi.mocked(item.getBoundingClientRect).mockReturnValue(
    new DOMRect(0, 20, 240, 45),
  );

  complete();
  await paint();
  vi.mocked(item.getBoundingClientRect).mockReturnValue(
    new DOMRect(0, 145, 240, 45),
  );
  await paint();

  expect(content.scrollTop).toBeGreaterThanOrEqual(70);
});

test('scrolling up while a replacement plan renders cancels the pending follow', async () => {
  const { content, complete, render } = planPlayer('React');
  render();
  complete();
  await paint();

  complete('PlanReading');
  content.dispatchEvent(new WheelEvent('wheel', { deltaY: -40 }));
  content.scrollTop = 0;
  await paint();

  expect(content.scrollTop).toBe(0);
});

test('the player stops waiting for a missing plan after two frames', async () => {
  const { content, complete, render } = planPlayer('Angular');

  complete();
  await paint();
  await paint();
  render();
  await paint();

  expect(content.scrollTop).toBe(0);
});
