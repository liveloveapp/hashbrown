/** Share the public count at the CDN so readers never spend their GitHub API quota. */
export async function GET(): Promise<Response> {
  try {
    const response = await fetch(
      'https://api.github.com/repos/liveloveapp/hashbrown',
      {
        signal: AbortSignal.timeout(3000),
        headers: { 'User-Agent': 'hashbrown.dev' },
        cache: 'no-store',
      },
    );
    if (response.ok) {
      const { stargazers_count: stars } = await response.json();
      if (Number.isSafeInteger(stars) && stars >= 0) {
        return Response.json(
          { stars },
          {
            headers: {
              'Cache-Control':
                'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
            },
          },
        );
      }
    }
  } catch {
    // The repository link still works with the last known count.
  }
  return new Response(null, {
    status: 204,
    headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60' },
  });
}
