---
title: 'Choosing a Model: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Choose a model by the task, output contract, latency, and failure behavior; configure it on the server.'
---

# Choosing a Model

<hb-docs-demo demo="canonical-workbench-structured-angular">
</hb-docs-demo>

A model turns context into a response. Choosing one starts with the job your application needs to do: answer a question, return typed data, select a known option, or propose a component. Those jobs place different demands on a model.

Hashbrown separates that choice from your Angular interface. The client sends a run to your endpoint; your server selects the provider and model. You can compare models while keeping the same application contract.

## Model compatibility

All four models passed the same live checks on December 30–31, 2026. The tests used Hashbrown's server adapters and chat runtime, which React and Angular share. The reasoning column shows what the adapter returned during the test.

| Model               | Streaming | Structured output | Tool calling | Reasoning             |
| ------------------- | --------- | ----------------- | ------------ | --------------------- |
| `gpt-6-luna`        | Passed    | Passed            | Passed       | Encrypted             |
| `gpt-6.3-astra`     | Passed    | Passed            | Passed       | Encrypted             |
| `claude-haiku-5-5`  | Passed    | Passed            | Passed       | Summary and encrypted |
| `gemini-4-hydrogen` | Passed    | Passed            | Passed       | Summary               |

- **Streaming** — The answer arrived in multiple text chunks before the run finished.
- **Structured output** — The model returned a JSON object with the requested `code` value and no extra properties.
- **Tool calling** — The model called a local lookup tool once with the expected argument and used its result in the next response.
- **Reasoning** — The adapter emitted start and end events with summary text, an encrypted value, or both. Only the summary is readable. An encrypted value can carry provider state across turns.

These results apply to the tested prompts and settings. Try your own schema and tools before choosing a deployment. To repeat the checks, follow the [live provider test instructions](https://github.com/liveloveapp/hashbrown/blob/main/tools/conformance/README.md#live-provider-checks). The tests make paid API requests.

## Start with the task

Write down a small set of representative inputs before comparing models. Include an ordinary request, an ambiguous request, a long conversation, and a request the application should decline. Keep the schema, tools, and instructions the same during the comparison.

| What to check        | What to observe                                                                         |
| -------------------- | --------------------------------------------------------------------------------------- |
| Required capability  | Does the selected deployment support your schema, tools, and output mode?               |
| Useful response time | When can the user read a useful value, and when does the run complete?                  |
| Result quality       | Does the response satisfy application rules as well as the schema?                      |
| Failure behavior     | How does the interface handle refusal, truncation, cancellation, or unavailable output? |
| Operating limits     | Can your service support the expected context size, traffic, and provider usage?        |

A fast first token is useful for a text preview. A short, valid completed result may matter more for a decision or an application write. Measure the behavior your user actually needs.

<hb-diagram diagram="request-boundary"> </hb-diagram>

## Select the model on the server

Here is a reusable server module for an OpenAI-backed AG-UI endpoint. Install the packages in the [OpenAI guide](/docs/angular/platform/openai), set the two environment variables, and pass the endpoint's validated run input and disconnect signal into this function. Your HTTP handler still owns authentication, authorization, request validation, and SSE encoding.

```ts
import type { RunAgentInput } from '@ag-ui/core';
import { HashbrownOpenAI } from '@hashbrownai/openai';

export function streamReply(input: RunAgentInput, signal?: AbortSignal) {
  const apiKey = process.env['OPENAI_API_KEY'];
  const model = process.env['OPENAI_MODEL'];
  if (!apiKey || !model)
    throw new Error('Configure the provider on the server');

  return HashbrownOpenAI.stream.text({ apiKey, model, input, signal });
}
```

The Angular resources do not take a provider `model` option. Keep provider credentials and unrestricted model identifiers out of browser configuration. Follow the [Quickstart](/docs/angular/start/quick) to connect the frontend to the endpoint.

## Route between models

If different tasks need different models, select among server-owned configurations after checking the caller's access. Separate endpoints can make that policy clear. A request for a short suggestion may use a different configuration from a long-running agent, while both return the protocol their client expects.

Changing providers also means checking provider capabilities. An adapter translates events; it cannot add schema or tool support that a deployment does not have. See [Platforms](/docs/angular/start/platforms) for the supported integration paths.

## Explore it in the workbench

For [structured output](/docs/angular/concept/structured-output), a fluent answer can still fail validation. Compare models against the same prompts, schema, and acceptance rules. Track how often each returns a complete, usable result, including on ambiguous inputs.

<hb-workbench-launcher lesson="structured-output">
</hb-workbench-launcher>

This example uses OpenAI. To isolate the effect of changing `OPENAI_MODEL`, start each comparison with the same conversation history and retain failed responses for analysis.
