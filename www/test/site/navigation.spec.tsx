import { renderToStaticMarkup } from 'react-dom/server';
import type { ComponentProps } from 'react';
import type Link from 'next/link';
import { expect, test, vi } from 'vitest';
import { Header } from '../../src/components/site/Header';
import { MenuLink } from '../../src/components/menus/MenuLink';

vi.mock('next/link', () => ({
  default: ({ prefetch, href, children }: ComponentProps<typeof Link>) => (
    <a href={String(href)} data-prefetch={String(prefetch)}>
      {children}
    </a>
  ),
}));

test('viewport changes do not schedule speculative page loads for navigation or API lists', () => {
  const navigation = (
    <>
      <Header sdk="react" />
      <MenuLink href="/api/react/useUiChat">useUiChat</MenuLink>
    </>
  );

  const html = renderToStaticMarkup(navigation);

  expect(html).toContain('href="/api/react/useUiChat"');
  expect(html.match(/data-prefetch="false"/g)).toHaveLength(6);
  expect(html).not.toContain('data-prefetch="undefined"');
});
