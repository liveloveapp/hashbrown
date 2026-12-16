// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';
import { pinWorkbenchInput } from '../examples/quickstart/server/workbench-app';

test('scripted results persist through completion but remain isolated by turn', () => {
  const store = createWorkbenchStore('text', { scripted: true });
  const result = { kind: 'http-retries', statuses: [429, 200], reply: 'Done' };

  store.send('Explain the returns policy.');
  store.record('parsed', result);
  store.settle('complete', 'stop');
  const finished = store.getSnapshot().frame;
  store.send('Explain the returns policy.');
  store.record('parsed', { kind: 'http-retries', statuses: 'invalid' });

  expect(finished?.release).toEqual(result);
  expect(finished?.application.plan).toBeNull();
  expect(store.getSnapshot().frame?.release).toBeUndefined();
});

test.each(['subagents', 'http-retries'] as const)(
  '%s runs a fixed script without exposing a provider route',
  (id) => {
    const host = document.createElement('div');
    const store = createWorkbenchStore('text', { scripted: true });
    const send = vi.fn();
    const shell = mountWorkbench(host, store, {
      framework: 'React',
      lesson: getWorkbenchLesson('?lesson=' + id),
      send,
      stop: vi.fn(),
      reset: vi.fn(),
    });
    const prompt = host.querySelector('textarea');
    const run = host.querySelector<HTMLButtonElement>('[data-send]');

    run?.form?.dispatchEvent(new Event('submit', { cancelable: true }));

    store.send('Explain the returns policy.');
    store.settle('complete', 'stop');

    expect(prompt?.hidden).toBe(true);
    expect(prompt?.readOnly).toBe(true);
    expect(prompt?.value).toBe('Explain the returns policy.');
    expect(run?.textContent).toContain('Run again');
    expect(send).toHaveBeenCalledWith(prompt?.value);
    expect(() => pinWorkbenchInput({}, id)).toThrow(/scripted/i);
    shell.dispose();
  },
);
