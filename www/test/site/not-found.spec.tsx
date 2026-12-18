import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import NotFound from '../../src/app/not-found';

test('missing pages keep the site navigation and give readers a way back', () => {
  const page = <NotFound />;

  const html = renderToStaticMarkup(page);
  const main = html.match(/<main[^>]*>(.*?)<\/main>/s)?.[1];

  expect(html).toContain('<header');
  expect(html).toContain('<footer');
  expect(main).toContain('Page not found');
  expect(main).toContain('href="/"');
  expect(main).toContain('href="/docs/angular/start/intro"');
});
