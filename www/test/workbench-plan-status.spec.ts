// @vitest-environment jsdom
import { expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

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
