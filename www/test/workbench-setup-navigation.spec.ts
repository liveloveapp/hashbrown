// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://workbench.hashbrown.dev/"}
import { expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { createWorkbenchLayoutStore } from '../examples/quickstart/runtime/workbench-layout';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

test.each([
  'production-recovery',
  'server-threads',
  'public-endpoint',
  'tools',
])('hosted %s only offers a new conversation when Live is available', (id) => {
  const host = document.createElement('div');
  const lesson = getWorkbenchLesson('?lesson=' + id);
  const layout = createWorkbenchLayoutStore();
  layout.set({ ...layout.get(), rail: false }, { persist: false });

  const view = mountWorkbench(
    host,
    createWorkbenchStore(lesson.format),
    {
      framework: 'React',
      lesson,
      send: vi.fn(),
      stop: vi.fn(),
      reset: vi.fn(),
    },
    { layout },
  );
  onTestFinished(() => view.dispose());

  expect(
    host.querySelector('.wb-nav [aria-label="New conversation"]') !== null,
  ).toBe(id === 'tools');
  expect(
    host.querySelector('.wb-nav [aria-label="Collapse sidebar"]'),
  ).toBeTruthy();
});
