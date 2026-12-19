import { receiptKey } from '../../../lib/analytics/receipt';

/**
 * Accept a local quickstart's opt-in form navigation. Carry the digest to the
 * next lesson in this tab only, keeping it out of URLs, referrers and cookies.
 */
export async function POST(request: Request) {
  const h = request.headers;
  const origin = h.get('origin') ?? '';
  if (
    !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(origin) ||
    h.get('sec-fetch-mode') !== 'navigate' ||
    h.get('sec-fetch-dest') !== 'document'
  )
    return new Response(null, { status: 403 });
  if (
    h.get('content-type') !== 'application/x-www-form-urlencoded' ||
    !['78', '80'].includes(h.get('content-length') ?? '')
  )
    return new Response(null, { status: 400 });
  const fields = /^receipt=(react|angular)\.([0-9a-f]{64})$/.exec(
    await request.text(),
  );
  if (!fields) return new Response(null, { status: 400 });
  const [, sdk, digest] = fields;
  const nonce = crypto.randomUUID();
  const next = '/docs/' + sdk + '/concept/ai-basics';
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>Continue to Messages and turns</title>
 <a href="${next}">Continue to Messages and turns</a>
 <script nonce="${nonce}">
 try {sessionStorage.setItem('${receiptKey}',JSON.stringify({sdk:'${sdk}',digest:'${digest}',at:Date.now()}))} catch {}
 location.replace('${next}');
 </script></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': `default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'nonce-${nonce}'`,
        'X-Robots-Tag': 'noindex',
      },
    },
  );
}
