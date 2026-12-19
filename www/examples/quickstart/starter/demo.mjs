// Serve only the built client and two fixed replies, on loopback.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

const root = process.argv[2];
const plans = [
  {
    title: 'Live demo',
    steps: ['Rehearse the opening.', 'Stream a chat on stage.'],
  },
  {
    title: 'Offline demo',
    steps: ['Rehearse the opening.', 'Play a local recording.'],
  },
];

/** Stream the same two plans as the video without calling a provider. */
async function replay(req, res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1000000) return res.writeHead(413).end();
    chunks.push(chunk);
  }
  const { threadId, runId, messages } = JSON.parse(
    Buffer.concat(chunks).toString(),
  );
  const index = messages.some((m) => m.role === 'assistant') ? 1 : 0;
  const messageId = randomUUID();
  const content = JSON.stringify({
    ui: [{ SummaryCard: { props: plans[index] } }],
  });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
  });
  const emit = (event) => res.write('data: ' + JSON.stringify(event) + '\n\n');
  emit({ type: 'RUN_STARTED', threadId, runId });
  emit({ type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' });
  for (const delta of content.match(/.{1,5}/g)) {
    if (res.destroyed) return;
    await pause(82);
    emit({ type: 'TEXT_MESSAGE_CONTENT', messageId, delta });
  }
  emit({ type: 'TEXT_MESSAGE_END', messageId });
  emit({ type: 'RUN_FINISHED', threadId, runId });
  res.end();
}

createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/chat')
      return await replay(req, res);
    const path = req.url === '/' ? '/index.html' : req.url;
    if (
      req.method !== 'GET' ||
      !/^\/(assets\/)?[\w-]+\.(js|css|html)$/.test(path)
    ) {
      return res.writeHead(404).end();
    }
    const file = await readFile(root + path, 'utf8');
    const html = path === '/index.html';
    const type = html
      ? 'text/html'
      : path.endsWith('.js')
        ? 'text/javascript'
        : 'text/css';
    res.setHeader('Content-Type', type + '; charset=utf-8');
    res.end(
      html
        ? file.replace(
            '<head>',
            '<head><script>window.__HASHBROWN_TELEMETRY_DISABLED__=true;document.documentElement.dataset.replay="true"</script>',
          )
        : file,
    );
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}).listen(4310, '127.0.0.1', () =>
  console.log('Two scripted replies · http://127.0.0.1:4310'),
);
