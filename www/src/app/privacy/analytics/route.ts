// A route handler keeps the site layout, collectors and analytics SDK off this page.
const domain = 'hashbrown.dev';
const path = '/privacy/analytics';
const noStore = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** Show the actual browser preference, including after a cookie was blocked. */
export function GET(request: Request) {
  const excluded = request.headers
    .get('cookie')
    ?.split(';')
    .some((part) => part.trim() === 'site_analytics_opt_out=1');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Website analytics · Hashbrown</title>
<style>
  body { margin: 0; background: #f7f8fa; color: #1c2430; font: 1rem/1.55 system-ui, sans-serif }
  main { max-width: 31rem; margin: 12vh auto; padding: 0 1.5rem }
  strong { color: #884014 }
  h1 { margin: .5rem 0 1rem; font-size: 1.8rem; line-height: 1.2; letter-spacing: -.03em }
  button { margin: .75rem 0; background: #1c2430; color: white; padding: .75rem 1rem; border: 0; border-radius: .5rem; font: inherit; cursor: pointer }
  small { display: block; margin-top: .75rem; color: #475363 }
</style>
</head>
<body>
<main>
  <strong>Hashbrown</strong>
  <h1>${excluded ? 'This browser is excluded' : 'Website analytics'}</h1>
  <p>${
    excluded
      ? 'Reload any other open Hashbrown tabs to apply your choice. New visits from this browser profile are excluded from website analytics.'
      : 'Keep visits from this browser profile out of Hashbrown website analytics. Repeat this on each browser and device you use.'
  }</p>
  <form method="post" action="${path}?exclude=${excluded ? '0' : '1'}">
    <button type="submit">${excluded ? 'Remove exclusion' : 'Exclude this browser'}</button>
  </form>
  <small>A first-party cookie remembers this choice for up to 400 days. Clearing site data removes it. Other privacy preferences and past events stay unchanged.</small>
</main>
</body>
</html>`;
  return new Response(html, {
    headers: {
      ...noStore,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

/** Only an explicit, same-origin submission can change the site exclusion. */
export function POST(request: Request) {
  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) {
    return new Response(null, { status: 403, headers: noStore });
  }
  const exclude = url.searchParams.get('exclude');
  if (exclude !== '1' && exclude !== '0') {
    return new Response(null, { status: 400, headers: noStore });
  }
  // The browser must be able to read this non-identifying flag before SDK startup.
  const production =
    url.hostname === domain || url.hostname === 'www.' + domain;
  const scope = production ? '; Domain=' + domain : '';
  const secure = production || url.protocol === 'https:' ? '; Secure' : '';
  const maxAge = exclude === '1' ? 400 * 86400 : 0;
  return new Response(null, {
    status: 303,
    headers: {
      ...noStore,
      Location: path,
      'Set-Cookie': `site_analytics_opt_out=${exclude}; Max-Age=${maxAge}; Path=/; SameSite=Lax${scope}${secure}`,
    },
  });
}
