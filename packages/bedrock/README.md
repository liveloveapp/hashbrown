<h1 align="center">Hashbrown</h1>

<p align="center">
  <img src="https://hashbrown.dev/image/logo/brand-mark.svg" alt="Hashbrown Logo" width="144px" height="136px"/>
  <br>
  <strong>AI chat and agents for your React or Angular app.</strong>
  <br>
  <em>Hashbrown is a headless TypeScript framework. The model renders your
    <br />components and calls your tools, in the browser, with any provider.</em>
  <br>
</p>

<p align="center">
  <a href="https://hashbrown.dev/"><strong>hashbrown.dev</strong></a>
  <br>
</p>

`@hashbrownai/bedrock` is the Node adapter for Amazon Bedrock. It maps an AG-UI run from Hashbrown's React or Angular packages to the Amazon Bedrock SDK and streams AG-UI events back. Your server keeps the API key.

## Getting Started

```sh
npm install @hashbrownai/bedrock @aws-sdk/client-bedrock-runtime @ag-ui/core @ag-ui/encoder --save
```

### Using TypeScript 6 on the server

The AWS SDK uses Node types such as `node:stream` and `Buffer`. TypeScript 6 no longer includes every installed `@types` package by default. If you see `TS2591`, install the Node declarations for the version of Node.js you run on the server. For example, for Node.js 24, run the following command.

```sh
npm install --save-dev @types/node@24
```

Add `node` to `compilerOptions.types` in your server's `tsconfig.json`. Keep any other entries you already have.

```json
{
  "compilerOptions": {
    "types": ["node"]
  }
}
```

You can keep `skipLibCheck` set to `false`. If your client and server have separate configurations, make this change in the server project only.

Deploy an Express server with a `/run` endpoint to use Hashbrown with Amazon Bedrock.

```ts
import type { RunAgentInput } from '@ag-ui/core';
import { EventEncoder } from '@ag-ui/encoder';
import { HashbrownBedrock } from '@hashbrownai/bedrock';

app.post('/run', async (req, res) => {
  const abortController = new AbortController();
  req.once('aborted', () => abortController.abort());
  res.once('close', () => abortController.abort());
  const stream = HashbrownBedrock.stream.text({
    clientOptions: { region: process.env.AWS_REGION ?? 'us-east-1' },
    model: process.env.BEDROCK_MODEL_ID!,
    input: req.body as RunAgentInput,
    signal: abortController.signal,
  });
  const encoder = new EventEncoder();

  res.header('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.header('Content-Type', encoder.getContentType());
  res.header('Connection', 'keep-alive');
  res.flushHeaders();

  for await (const event of stream) {
    res.write(encoder.encodeSSE(event));
  }

  if (!res.writableEnded) {
    res.end();
  }
});
```

## Docs

[Read the docs for the Hashbrown Amazon Bedrock adapter](https://hashbrown.dev/docs/react/platform/bedrock).

Stuck? Ask Brian at https://hashbrown.dev/unstuck.
