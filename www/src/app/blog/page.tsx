import type { Metadata } from 'next';
import { BlogIndex } from '../../components/blog/BlogIndex';
import { toPostSummary } from '../../components/blog/PostPreview';
import { listBlogPosts } from '../../lib/content';
import { DEFAULT_CARD_IMAGE, pageMetadata } from '../../lib/site-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Blog: Hashbrown',
  description:
    'Read release notes, watch talks, and learn how teams build generative interfaces with Hashbrown for React and Angular.',
  image: DEFAULT_CARD_IMAGE,
  path: '/blog',
});

/** Blog index, newest first. Post bodies stay on the server. */
export default function BlogIndexPage() {
  return <BlogIndex posts={listBlogPosts().map(toPostSummary)} />;
}
