import { expect, test } from 'vitest';
import { currentSiteAnnouncement } from '../../src/lib/announcements/catalog';
import { listBlogPosts, readDoc, SDKS } from '../../src/lib/content';
import { docsMenuSections } from '../../src/components/menus/docs-menu.data';

test('the December 15 release banner appears only in its planned window', () => {
  const before = new Date('2026-12-15T17:59:59Z');
  const launch = new Date('2026-12-15T18:00:00Z');
  const expiry = new Date('2027-03-15T18:00:00Z');

  const banner = currentSiteAnnouncement(launch);

  expect(currentSiteAnnouncement(before)?.id).toBe('v0-8-decisions');
  expect(banner?.href).toBe('/blog/2026-12-15-hashbrown-v-0-9-0');
  expect(banner?.expiresAt).toBe('2027-03-15T18:00:00Z');
  expect(currentSiteAnnouncement(expiry)?.id).not.toBe(banner?.id);
});

test('the 0.9 announcement links to its dated article with the six embedded demos and three linked lessons', () => {
  const post = listBlogPosts().find(({ slug }) =>
    slug.endsWith('-hashbrown-v-0-9-0'),
  );
  const date = post?.slug.slice(0, 10);

  const pill = currentSiteAnnouncement(new Date(date + 'T18:00:00Z'));

  expect(post).toBeDefined();
  expect(pill?.href).toBe('/blog/' + post?.slug);
  expect(pill?.publishedAt).toBe(date + 'T18:00:00Z');
  expect(pill?.runtime).toBeUndefined();
  expect(post?.body).toContain('<hb-workbench lesson="prose">');
  expect(post?.body).toContain('<hb-workbench lesson="tool-grouping">');
  expect(post?.body).toContain('<hb-workbench lesson="http-retries">');
  expect(post?.body).toContain('<hb-workbench lesson="subagents">');
  expect(post?.body?.match(/<hb-workbench /g)).toHaveLength(6);
  for (const lesson of ['schema-interop', 'conversation-recovery'])
    expect(post?.body).toContain(`<hb-workbench lesson="${lesson}">`);
  for (const lesson of [
    'expose-markdown',
    'sources-attribution',
    'provider-code-execution',
  ])
    for (const sdk of SDKS)
      expect(post?.body).toContain(`${sdk}.html?lesson=${lesson}`);
  expect(post?.body).not.toMatch(/<hb-(?:subagent|http-retry)-demo>/);
});

for (const sdk of SDKS) {
  test(
    sdk +
      ' links the release article to the migration guide and schema recipes',
    () => {
      const post = listBlogPosts().find(({ slug }) =>
        slug.endsWith('-hashbrown-v-0-9-0'),
      );
      const pages = [
        'migrations/v0-9',
        'recipes/prose',
        'recipes/using-zod',
        'recipes/using-arktype',
      ];

      const menu = docsMenuSections(sdk).flatMap((section) =>
        section.links.map((link) => link.href),
      );

      for (const path of pages) {
        const href = '/docs/' + sdk + '/' + path;
        expect(post?.body).toContain(href);
        expect(readDoc(sdk, path.split('/'))).toBeDefined();
        expect(menu).toContain(href);
      }
      expect(readDoc(sdk, ['migrations', 'v0-9'])?.body).toContain(
        '^2.22.0 || ^3.9.0',
      );
    },
  );
}

for (const sdk of SDKS) {
  test(`${sdk} provides a copyable 0.8 to 0.9 migration prompt`, () => {
    const page = readDoc(sdk, ['migrations', 'v0-9']);
    const rename =
      sdk === 'angular' ? 'hbProseRender*' : 'createProseNodeRenderers';

    const prompt = page?.body
      .split('<hb-code-example header="migration-prompt.md">')[1]
      ?.split('</hb-code-example>')[0];

    expect(page?.body).toContain('](#migrate-with-an-ai-assistant)');
    expect(prompt).toContain('0.8.x to 0.9.0');
    expect(prompt).toContain(`/docs/${sdk}/migrations/v0-9`);
    for (const term of [
      rename,
      'Chat.Internal',
      'Chat.helpers',
      'Chat.Api',
      'exposeMarkdown',
      '^2.22.0 || ^3.9.0',
    ]) {
      expect(prompt).toContain(term);
    }
  });
}

test('the published npm release has current instructions in both migration guides and the article', () => {
  const pages = [
    listBlogPosts().find((post) => post.slug.endsWith('v-0-9-0')),
    ...SDKS.map((sdk) => readDoc(sdk, ['migrations', 'v0-9'])),
  ];

  const pending = pages.filter((page) =>
    page?.body.includes('once 0.9.0 is available'),
  );

  expect(pending).toHaveLength(0);
});
