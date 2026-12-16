// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { signal, untracked } from '@angular/core';
import ts from 'typescript';
import { expect, test, vi } from 'vitest';
import * as capture from '../examples/quickstart/runtime/workbench';
import * as lessons from '../examples/quickstart/runtime/workbench-lessons';
import * as production from '../examples/quickstart/runtime/workbench-production';
import * as client from '../examples/quickstart/runtime/workbench-production-client';
import * as controls from '../examples/quickstart/runtime/workbench-production-controls';
import * as transport from '../examples/quickstart/runtime/workbench-transport';
import * as view from '../examples/quickstart/runtime/workbench-view';
import { serverWorkbenchAngularChat } from './workbench-server-angular-session';

test('Angular re-enables production controls on return to Live without another SDK event', () => {
  window.history.replaceState(
    null,
    '',
    '?lesson=production-recovery&mode=live',
  );
  const host = document.createElement('div');
  const active = signal(true);
  const navigation = signal({
    currentId: '2',
    activeId: '2',
    conversations: [
      { id: '1', label: 'Example' },
      { id: '2', label: 'Live' },
    ],
    create: vi.fn(),
    select: vi.fn(),
  });
  const chat = {
    ...serverWorkbenchAngularChat(),
    state: signal(production.PRODUCTION_INITIAL_STATE),
  };
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const effects: (() => void)[] = [];
  const cleanup: (() => void)[] = [];
  const flush = () => effects.forEach((fn) => fn());
  const inputs = [active, navigation];
  const modules: Record<string, unknown> = {
    '@angular/core': {
      signal,
      untracked,
      Component: () => (value: unknown) => value,
      ChangeDetectionStrategy: { OnPush: 0 },
      inject: () => ({ onDestroy: (fn: () => void) => cleanup.push(fn) }),
      input: { required: () => inputs.shift() },
      viewChild: { required: () => () => ({ nativeElement: host }) },
      effect: (fn: (onCleanup: (callback: () => void) => void) => void) => {
        let dispose: (() => void) | undefined;
        effects.push(() => {
          dispose?.();
          dispose = undefined;
          fn((callback) => {
            dispose = callback;
          });
        });
        cleanup.push(() => dispose?.());
      },
    },
    '@hashbrownai/angular': { chatResource: () => chat },
    '../../../runtime/workbench': capture,
    '../../../runtime/workbench-lessons': lessons,
    '../../../runtime/workbench-production': production,
    '../../../runtime/workbench-production-client': client,
    '../../../runtime/workbench-production-controls': controls,
    '../../../runtime/workbench-transport': transport,
    '../../../runtime/workbench-view': view,
  };
  const source = readFileSync(
    'www/examples/quickstart/angular/src/app/production-workbench.ts',
    'utf8',
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      experimentalDecorators: true,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports: Record<string, unknown> = {};
  new Function('require', 'exports', code)(
    (name: string) => modules[name],
    exports,
  );
  const Session = exports['ProductionWorkbenchConversation'] as new () => {
    ngAfterViewInit(): void;
  };
  const session = new Session();
  const create = () =>
    host.querySelector<HTMLButtonElement>(
      '[aria-label="Production recovery controls"] button',
    );
  const id = () =>
    host.querySelector<HTMLInputElement>('[aria-label="Thread ID"]');
  // Angular can observe the initial workflow before the production client mounts.
  flush();
  session.ngAfterViewInit();
  flush();
  expect(create()?.disabled).toBe(false);

  active.set(false);
  // A workflow update while hidden records the disabled state.
  chat.value.set([
    { id: 'restored', role: 'user', content: 'Review the plan' },
  ]);
  flush();
  active.set(true);
  flush();

  expect(create()?.disabled).toBe(false);
  expect(id()?.disabled).toBe(false);
  expect(
    host.querySelectorAll('[aria-label="Production recovery controls"]'),
  ).toHaveLength(1);
  expect(fetch).not.toHaveBeenCalled();
  expect(chat.sendMessage).not.toHaveBeenCalled();
  cleanup.forEach((fn) => fn());
});
