import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { docsComponents } from '../../src/components/docs-components';
import { listBlogPosts } from '../../src/lib/content';
import { renderMarkdown } from '../../src/lib/markdown';

test('the pickup introduction includes the narrated demo with English captions', async () => {
  const post = listBlogPosts().find(
    (entry) => entry.slug === '2026-12-17-hashbrown-v-0-10-0',
  );
  const intro = post?.body.split('## What time is my pickup?')[0] ?? '';

  const result = await renderMarkdown(intro, docsComponents('react'));
  const html = renderToStaticMarkup(result.content);

  expect(html).toContain('<video');
  expect(html).toMatch(/<\/video>.*<table.*Skillet.*Zod.*ArkType.*1234Z/s);
  expect(html).toContain('controls');
  expect(html).toContain('preload="none"');
  expect(html).not.toMatch(/autoPlay|muted/i);
  expect(html).toContain('kind="captions"');
  for (const suffix of ['.mp4', '.vtt', '.jpg', '.txt']) {
    const path = '/video/blog/streaming-with-zod' + suffix;
    expect(html).toContain(path);
    expect(
      existsSync(resolve(import.meta.dirname, '../../public' + path)),
    ).toBe(true);
  }
});

test('the transcript describes the pickup window shown on the clock', () => {
  const path = resolve(
    import.meta.dirname,
    '../../public/video/blog/streaming-with-zod.txt',
  );

  const transcript = readFileSync(path, 'utf8');

  expect(transcript).toContain('0 min');
  expect(transcript).toContain('2 hours');
});
