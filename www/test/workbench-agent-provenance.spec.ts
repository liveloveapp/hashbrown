// @vitest-environment jsdom
import { within } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

for (const framework of ['React', 'Angular'] as const) {
  test(`${framework} agent prompts distinguish a new outline from a completed one`, () => {
    const host = document.createElement('div');
    document.body.append(host);
    const send = vi.fn();
    const shell = mountWorkbench(
      host,
      createWorkbenchStore('history'),
      {
        framework,
        lesson: getWorkbenchLesson('?lesson=agent-decisions'),
        send,
        stop: vi.fn(),
        reset: vi.fn(),
      },
      { embed: 'live' },
    );
    onTestFinished(() => {
      shell.dispose();
      host.remove();
    });
    const ui = within(host);
    const prompt = ui.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Your message',
    });

    const initial = prompt.value;
    ui.getByRole('button', { name: 'Follow-up' }).click();
    const followUp = prompt.value;
    ui.getByRole('button', { name: 'First prompt' }).click();

    expect(initial).toContain('I have not prepared an outline yet.');
    expect(followUp).toContain('The outline is complete.');
    expect(prompt.value).toBe(initial);
    expect(send).not.toHaveBeenCalled();
  });
}

test('an unavailable agent classifier does not claim a live model produced the application fallback', () => {
  const store = createWorkbenchStore('history');
  store.recordHistory({ messages: [], isLoading: false });
  store.send('Outline the demo');
  store.record('source', { source: 'provider' });
  store.record('event', {
    type: 'CUSTOM',
    name: 'workbench.agent-decision',
    value: {
      value: null,
      meta: null,
      handler: 'clarify',
      fallback: 'unavailable',
    },
  });
  const host = document.createElement('div');
  const shell = mountWorkbench(host, store, {
    framework: 'React',
    lesson: getWorkbenchLesson('?lesson=agent-decisions'),
    send: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  });

  expect(host.querySelector('[data-source]')?.textContent).toBe(
    'Classifier unavailable',
  );

  shell.dispose();
});
