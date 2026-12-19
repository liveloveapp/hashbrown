import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { docsComponents } from '../src/components/docs-components';
import { listBlogPosts, readDoc } from '../src/lib/content';
import { renderMarkdown } from '../src/lib/markdown';

// next/dynamic resolves asynchronously outside Next; render the client panel
// directly. The build check covers the split itself.
vi.mock('../src/components/workbench/WorkbenchPanelLoader', async () => ({
  WorkbenchPanelLoader: (
    await import('../src/components/workbench/WorkbenchPanelClient')
  ).WorkbenchPanelClient,
}));

const render = async (md: string) =>
  renderToStaticMarkup(
    (await renderMarkdown(md, docsComponents('react'))).content,
  );

test('renders hb-code-example as the CodeExample component around highlighted code', async () => {
  const md =
    '<hb-code-example header="terminal">\n\n```sh\nnpm i\n```\n\n</hb-code-example>';

  const html = await render(md);

  expect(html).toContain('data-component="code-example"');
  expect(html).toContain('terminal');
  expect(html).toContain('class="shiki hashbrown"');
});

test('resolves relative next-step links against the SDK', async () => {
  const md =
    '<hb-next-steps>\n  <hb-next-step link="concept/components">\n    <div><h4>Components</h4></div>\n  </hb-next-step>\n</hb-next-steps>';

  const html = await render(md);

  expect(html).toContain('href="/docs/react/concept/components"');
});

test('keeps absolute next-step links as they are', async () => {
  const md =
    '<hb-next-steps>\n  <hb-next-step link="/api/react/UseChatResult">\n    <div>x</div>\n  </hb-next-step>\n</hb-next-steps>';

  const html = await render(md);

  expect(html).toContain('href="/api/react/UseChatResult"');
});

test('renders canonical references as API links', async () => {
  const html = await render('Use @hashbrownai/react!useChat:function here.');

  expect(html).toContain('href="/api/react/useChat"');
  expect(html).toContain('>useChat</a>');
});

test('renders icon elements as SVGs', async () => {
  const html = await render('<hb-components></hb-components>');

  expect(html).toContain('<svg');
});

test('keeps HTML attributes such as class on plain elements', async () => {
  const html = await render('<p class="subtitle">Hello</p>');

  expect(html).toContain('<p class="subtitle">Hello</p>');
});

test('marks custom elements the spike has not ported', async () => {
  const html = await render('<hb-not-ported title="x">hi</hb-not-ported>');

  expect(html).toContain('data-unported="hb-not-ported"');
  expect(html).toContain('hi');
});

test('renders the full React quick start page without unported elements', async () => {
  const doc = readDoc('react', ['start', 'quick']);

  const html = renderToStaticMarkup(
    (await renderMarkdown(doc?.body ?? '', docsComponents('react'))).content,
  );

  expect(html).toContain('<h1');
  expect(html).not.toContain('data-unported');
  const blocks = doc?.body.match(/<hb-code-example /g) ?? [];
  expect(blocks.length).toBeGreaterThan(5);
  expect(html.match(/data-component="code-example"/g)).toHaveLength(
    blocks.length,
  );
  expect(html).toContain('/video/docs/quickstart-chat-react.mp4');
  expect(html).toContain('class="quickstart-paths"');
  expect(html).toContain('href="/quickstart/react.zip"');
});

test('returns the page headings for the table of contents', async () => {
  const doc = readDoc('react', ['start', 'quick']);

  const { headings } = await renderMarkdown(
    doc?.body ?? '',
    docsComponents('react'),
  );

  expect(headings[0]).toEqual({
    level: 1,
    text: 'React Quickstart',
    id: 'react-quickstart',
  });
  expect(headings.map((h) => h.id)).toContain('install-hashbrown');
});

test('renders hb-workbench as the inline workbench panel for the page SDK', async () => {
  const md = '<hb-workbench lesson="tools">\n</hb-workbench>';

  const html = await render(md);

  expect(html).not.toContain('data-unported');
  expect(html).toContain('/react.html?lesson=tools');
});

test('hb-workbench with an unknown lesson fails the render', async () => {
  const md = '<hb-workbench lesson="nope">\n</hb-workbench>';

  const rendering = render(md);

  await expect(rendering).rejects.toThrow('Unknown workbench lesson: nope');
});

test('renders hb-workbench-launcher as a closed launcher for the lesson', async () => {
  const md = '<hb-workbench-launcher lesson="tools">\n</hb-workbench-launcher>';

  const html = await render(md);

  expect(html).not.toContain('data-unported');
  expect(html).toContain('Try this in the workbench: <strong>Tools</strong>');
  expect(html).not.toContain('<iframe');
});

test('hb-workbench-launcher with an unknown lesson fails the render', async () => {
  const md = '<hb-workbench-launcher lesson="nope">\n</hb-workbench-launcher>';

  const rendering = render(md);

  await expect(rendering).rejects.toThrow('Unknown workbench lesson: nope');
});

test('gives each code example a stable id from its order and header', async () => {
  const md =
    '<hb-code-example header="src/A b.ts">\n\n```ts\na\n```\n\n</hb-code-example>\n\n<hb-code-example header="src/A b.ts">\n\n```ts\nb\n```\n\n</hb-code-example>';

  const first = await render(md);
  const second = await render(md);

  expect(first.match(/id="(code-example-[^"]+)"/g)).toEqual([
    'id="code-example-0-src-a-b-ts"',
    'id="code-example-1-src-a-b-ts"',
  ]);
  expect(second).toBe(first);
});

test('the release post renders every lesson with its own framework selector', async () => {
  const md =
    listBlogPosts().find(({ slug }) => slug === '2026-12-15-hashbrown-v-0-9-0')
      ?.body ?? '';
  const { renderDocsMarkdown } =
    await import('../src/components/docs-markdown');

  const post = await renderDocsMarkdown(md, 'react', 'blog/release');
  const html = renderToStaticMarkup(post.content);

  expect(html).toContain('aria-label="Tool grouping framework"');
  expect(html).toContain('aria-label="Subagents framework"');
  expect(html).toContain('aria-label="HTTP retries framework"');
  expect(html).toContain('aria-label="Prose framework"');
  expect(html).toContain('aria-label="Schema interop framework"');
  expect(html).toContain('aria-label="Conversation recovery framework"');
  expect(html).not.toContain('Try this in the workbench');
});
