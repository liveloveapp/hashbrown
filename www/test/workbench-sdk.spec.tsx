// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { WorkbenchPanel } from '../src/components/workbench/WorkbenchPanel';
import { useSiteConfig } from '../src/components/use-site-config';
import {
  frameworkCookie,
  rememberFramework,
  workbenchEntry,
} from '../examples/quickstart/runtime/workbench-sdk';

vi.mock('../src/components/workbench/WorkbenchPanelLoader', async () => ({
  WorkbenchPanelLoader: (
    await import('../src/components/workbench/WorkbenchPanelClient')
  ).WorkbenchPanelClient,
}));

function SitePreference() {
  const { config, update } = useSiteConfig();
  return <button onClick={() => update({ sdk: 'react' })}>{config.sdk}</button>;
}

function prepare() {
  onTestFinished(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    document.cookie = 'hb-sdk=; Max-Age=0; Path=/';
  });
  vi.stubGlobal(
    'IntersectionObserver',
    class Observer {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
}

function renderExamples() {
  const source = { files: [], commit: 'abc' };
  return render(
    <>
      <SitePreference />
      <WorkbenchPanel lesson="tools" sdk="react" alternateSource={source} />
      <WorkbenchPanel lesson="prose" sdk="react" alternateSource={source} />
      <WorkbenchPanel lesson="tools" sdk="react" />
    </>,
  );
}

test('a saved SDK applies to every blog panel and link, with docs pinned to the page SDK', () => {
  prepare();
  localStorage.setItem(
    'config',
    JSON.stringify({ sdk: 'angular', provider: 'google', backend: 'hono' }),
  );

  const { getAllByRole, getByRole } = renderExamples();
  const links = () =>
    getAllByRole('link', { name: 'Open full workbench' }).map(
      (link) => new URL((link as HTMLAnchorElement).href).pathname,
    );

  expect(links()).toEqual(['/angular.html', '/angular.html', '/react.html']);
  expect(document.cookie).toContain('hb-sdk=angular');
  const trigger = getByRole('button', { name: 'Angular framework for Tools' });
  fireEvent.click(trigger);
  const option = getAllByRole('menuitemradio', { name: 'React' })[0];
  (option.closest('[role="menu"]') as HTMLElement).hidePopover = vi.fn();
  fireEvent.click(option);
  expect(links()).toEqual(['/react.html', '/react.html', '/react.html']);
  expect(getByRole('button', { name: 'react' })).toBeTruthy();
  expect(JSON.parse(localStorage.getItem('config') ?? 'null')).toEqual({
    sdk: 'react',
    provider: 'google',
    backend: 'hono',
  });
  expect(document.cookie).toContain('hb-sdk=react');
});

test('the site picks up a standalone change when the reader returns to the tab', () => {
  prepare();
  const { getByRole } = renderExamples();
  fireEvent.click(getByRole('button', { name: 'angular' }));

  rememberFramework('angular');
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });

  expect(
    getByRole('button', { name: 'Angular framework for Prose' }),
  ).toBeTruthy();
  expect(JSON.parse(localStorage.getItem('config') ?? 'null').sdk).toBe(
    'angular',
  );
});

test('a failed write leaves the current choice visible even if older preferences remain readable', () => {
  prepare();
  localStorage.setItem(
    'config',
    JSON.stringify({ sdk: 'angular', provider: 'google', backend: 'hono' }),
  );
  const { getByRole } = renderExamples();
  const failedWrite = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(() => {
      throw new Error('full');
    });

  fireEvent.click(getByRole('button', { name: 'angular' }));
  failedWrite.mockRestore();

  expect(
    getByRole('button', { name: 'React framework for Tools' }),
  ).toBeTruthy();
  fireEvent.click(getByRole('button', { name: 'react' }));
});

test('multiple panels update together even with browser persistence disabled', () => {
  prepare();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Document.prototype, 'cookie', 'get').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Document.prototype, 'cookie', 'set').mockImplementation(() => {
    throw new Error('blocked');
  });
  const { getByRole } = renderExamples();

  fireEvent.click(getByRole('button', { name: 'angular' }));

  expect(getByRole('button', { name: 'react' })).toBeTruthy();
  expect(
    getByRole('button', { name: 'React framework for Tools' }),
  ).toBeTruthy();
});

test('the shared cookie is scoped to Hashbrown subdomains or the current dev host', () => {
  const production = new URL('https://workbench.hashbrown.dev/');
  const dev = new URL('http://localhost:4380/');
  const preview = new URL('https://example.vercel.app/');

  const pair = frameworkCookie('react', production);

  expect(pair).toContain('Domain=hashbrown.dev');
  expect(pair).toContain('Secure');
  expect(pair).toContain('SameSite=Lax');
  expect(frameworkCookie('angular', dev)).not.toMatch(/Domain|Secure/);
  expect(frameworkCookie('angular', preview)).not.toContain('Domain');
});

test('the generic workbench entry resolves a saved SDK, preserving query and fragment', () => {
  prepare();
  const url = new URL(
    'https://workbench.hashbrown.dev/?lesson=tools&mode=live#step',
  );
  document.cookie = 'hb-sdk=invalid; Path=/';
  const invalid = workbenchEntry(url);

  rememberFramework('angular');

  expect(invalid).toBe('/react.html?lesson=tools&mode=live#step');
  expect(workbenchEntry(url)).toBe('/angular.html?lesson=tools&mode=live#step');
});
