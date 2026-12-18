import { expect, test } from 'vitest';
import { currentSiteAnnouncement } from '../../src/lib/announcements/catalog';
import { listBlogPosts } from '../../src/lib/content';

test('the v0.10 banner opens the public release article with both pickup lessons', () => {
  const slug = '2026-12-17-hashbrown-v-0-10-0';
  const launch = new Date('2026-12-17T18:00:00Z');

  const post = listBlogPosts().find((entry) => entry.slug === slug);
  const banner = currentSiteAnnouncement(launch);

  expect(post?.body).toContain('<hb-workbench lesson="custom-schema">');
  expect(post?.body).toContain('<hb-workbench lesson="schema-interop">');
  expect(banner?.href).toBe('/blog/' + slug);
  expect(banner?.text).toContain('v0.10.0');
  expect(banner?.runtime).toBeUndefined();
  expect(banner?.expiresAt).toBe('2027-03-17T18:00:00Z');
});
