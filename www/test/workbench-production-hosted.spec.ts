// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://workbench.hashbrown.dev/react.html?lesson=production-recovery&mode=live"}
import { expect, onTestFinished, test, vi } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import { getWorkbenchLesson } from '../examples/quickstart/runtime/workbench-lessons';
import { createProductionClient } from '../examples/quickstart/runtime/workbench-production-client';
import { mountProductionControls } from '../examples/quickstart/runtime/workbench-production-controls';
import { mountWorkbench } from '../examples/quickstart/runtime/workbench-view';

function setup() {
  const store = createWorkbenchStore('workflow');
  const request = vi.fn();
  const storage = vi.fn();
  const sdk = { revision: 0, busy: false, restore: vi.fn(), resume: vi.fn() };
  const client = createProductionClient(
    store,
    () => sdk,
    () => true,
    request,
    storage,
  );
  onTestFinished(() => client.dispose());
  return { client, store, request, storage, sdk };
}

test('hosted recovery cannot restore storage, select, create, read, approve or send', async () => {
  const { client, request, storage, sdk } = setup();

  client.mount();
  client.select('saved');
  await client.create();
  await client.read();
  await client.read(true);
  client.approve(true);

  expect(client.state().threadId).toBe('');
  expect(client.sendable()).toBe(false);
  expect(client.mutable()).toBe(false);
  expect(request).not.toHaveBeenCalled();
  expect(storage).not.toHaveBeenCalled();
  expect(sdk.restore).not.toHaveBeenCalled();
  expect(sdk.resume).not.toHaveBeenCalled();
});

for (const framework of ['React', 'Angular'] as const) {
  test(
    framework +
      ' hosted Live recovery links to its local setup without a composer or server controls',
    () => {
      const { client, store } = setup();
      const host = document.createElement('div');
      const send = vi.fn();
      const shell = mountWorkbench(host, store, {
        framework,
        managedChat: true,
        lesson: getWorkbenchLesson(window.location.search),
        send,
        stop: vi.fn(),
        reset: vi.fn(),
      });
      onTestFinished(() => shell.dispose());

      client.mount();
      const dispose = mountProductionControls(
        shell.live,
        store,
        client,
        framework,
      );
      onTestFinished(dispose);
      const controls = shell.live.querySelector(
        '[aria-label="Production recovery controls"]',
      );
      const form = host.querySelector<HTMLFormElement>('form.wb-composer');
      form?.dispatchEvent(new Event('submit', { cancelable: true }));

      expect(controls?.textContent).toContain('TypeScript/Postgres');
      expect(controls?.querySelector('a')?.href).toBe(
        'https://hashbrown.dev/docs/' +
          framework.toLowerCase() +
          '/platform/b4run#run-the-reference',
      );
      expect(controls?.querySelector('button, input')).toBeNull();
      expect(form?.hidden).toBe(true);
      expect(send).not.toHaveBeenCalled();
      expect(
        host.querySelector<HTMLElement>('.wb-result-compose')?.hidden,
      ).toBe(true);
      expect(
        host.querySelector<HTMLElement>('.wb-result-pending')?.hidden,
      ).toBe(true);
    },
  );
}

for (const id of ['production-recovery', 'server-threads', 'public-endpoint']) {
  test(
    id + ' hosted setup hides the empty rail and keeps Source available',
    () => {
      const host = document.createElement('div');
      const shell = mountWorkbench(
        host,
        createWorkbenchStore(
          id === 'production-recovery' ? 'workflow' : 'history',
        ),
        {
          framework: 'React',
          lesson: getWorkbenchLesson('?lesson=' + id),
          send: vi.fn(),
          stop: vi.fn(),
          reset: vi.fn(),
        },
        { embed: 'live' },
      );
      onTestFinished(() => shell.dispose());

      const visible = [
        ...host.querySelectorAll<HTMLButtonElement>('.wb-result-views button'),
      ]
        .filter((button) => !button.hidden)
        .map((button) => button.textContent);

      expect(visible).toEqual(['Source']);
      expect(host.querySelector<HTMLElement>('.wb-result-rail')?.hidden).toBe(
        true,
      );
      expect(
        host.querySelector<HTMLElement>('.wb-result-inspect')?.hidden,
      ).toBe(true);
    },
  );
}
