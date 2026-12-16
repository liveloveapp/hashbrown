import { expect, test, vi } from 'vitest';
import { GET } from '../../src/app/%5F/github-stars/route';

test('the shared star count returns only the count and caches successful responses', async () => {
  const fetchRepo = vi
    .fn()
    .mockResolvedValue(Response.json({ stargazers_count: 1532, id: 1 }));
  vi.stubGlobal('fetch', fetchRepo);

  const response = await GET();

  expect(fetchRepo.mock.calls[0][0]).toBe(
    'https://api.github.com/repos/liveloveapp/hashbrown',
  );
  expect(await response.json()).toEqual({ stars: 1532 });
  expect(response.headers.get('cache-control')).toContain('s-maxage=3600');
});

test.each([
  () => new Response(null, { status: 403 }),
  () => Response.json({ stargazers_count: -1 }),
  () => Promise.reject(new Error('timeout')),
])(
  'an unavailable count leaves the cached value intact and retries later',
  async (fetchRepo) => {
    vi.stubGlobal('fetch', fetchRepo);

    const response = await GET();

    expect(response.status).toBe(204);
    expect(response.headers.get('cache-control')).toContain('s-maxage=60');
  },
);
