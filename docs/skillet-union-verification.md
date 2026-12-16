# Skillet union verification

## What should I ship?

Use a closed object with a required property containing `s.anyOf()` for response schemas and client tools. Give each object a distinct required string literal under the same key. Skillet chooses locally and continues to send ordinary JSON Schema. Adding a wrapper automatically would change the JSON stored in history and the tool contract.

## Live observations on December 15, 2026

These are results for the local 0.10 development checkout based on `f13b185c`. The probes exercised the actual adapters with synthetic prompts, consumed the AG-UI event stream and ran the completed text or tool arguments through `s.parseAsync()`. They requested tool calls without executing a business action. The tests below cover actual handler invocation and replay separately.

Each cell counts successful attempts over total attempts. Both tags were requested three times per model, except for the single-branch control. A rejected schema stopped that case for that model. Each root tool or response failure in the table is one attempt per model. Rows combine both models unless otherwise noted.

| Provider and models                               | Control | Root response | Required field | Array field | Root tool | Tool field |
| ------------------------------------------------- | ------- | ------------- | -------------- | ----------- | --------- | ---------- |
| OpenAI `gpt-6-luna`, `gpt-6.3-astra`              | 6/6     | 0/2           | 12/12          | 12/12       | 0/2       | 12/12      |
| Azure OpenAI `gpt-4.1-mini`, `gpt-5-mini`         | 6/6     | 0/2           | 12/12          | 12/12       | 0/2       | 12/12      |
| Anthropic `claude-sonnet-5-5`, `claude-haiku-5-5` | 6/6     | 12/12         | 12/12          | 12/12       | 0/2       | 12/12      |
| Google `gemini-4-argon`, `gemini-3.5-flash-lite`  | 6/6     | 12/12         | 12/12          | 12/12       | 12/12     | 11/12      |
| Ollama `qwen2.5:14b`                              | 3/3     | 6/6           | 6/6            | 6/6         | 6/6       | 6/6        |

- OpenAI and Azure OpenAI rejected both root schemas because the root needs `type: "object"`. The adapters sent `anyOf` as supplied.
- The Anthropic adapter rejected the two root tool definitions before making a request. This is a local parameter check. The same models accepted root unions for responses.
- One `gemini-4-argon` tool stream had no `RUN_FINISHED` with a 30-second deadline. The cause is unresolved. A separate run with a 65-second deadline passed all six attempts, three per tag. Keep those retries separate from the initial results.
- See the [December 16 Bedrock checks](#bedrock-on-december-16-2026) for Sonnet 4.6. Vertex AI, additional local models, native browser models and alternative provider modes were outside this run. TypeSafe decisions have their own schema contract.

## Repeat the probe

U01 uses `book` and `booking` to exercise a shared prefix. Build both objects in this order. The custom check accepts only `"42"` and the transform produces the number `42`.

```ts
import { s } from '@hashbrownai/core';

const options = ['book', 'booking'].map((kind) =>
  s.object(kind, {
    kind: s.literal(kind),
    id: s.custom({
      schema: s.string('Identifier'),
      validate(value, ctx) {
        if (value !== '42') ctx.addIssue({ message: 'Wrong identifier' });
      },
      transform: (value) => Number(value),
    }),
  }),
);
const choice = s.anyOf(options);
const nested = s.object('Lookup', { request: choice });
const list = s.object('Lookups', { requests: s.array('Requests', choice) });
```

Use `s.toJsonSchema()` with `options[0]` as a control, then `choice`, `nested` and `list` in `forwardedProps.hashbrown.responseSchema`. In a separate run set the `lookup` tool's parameters to `choice`, then `nested`. Use the prompt `Return exactly this JSON. ` followed by the requested JSON, or `Call lookup exactly once with these arguments. ` followed by the arguments. For example, use `{"request":{"kind":"booking","id":"42"}}` with `nested`. Require a terminal event, the requested tag, a numeric result of 42, and exactly one correctly named call for a tool request. Check that the adapter preserves `anyOf` before attributing a rejection to the service. Recheck model access before repeating a paid run.

## Direct Anthropic Opus 5.5 on December 16, 2026

All 27 live requests through `HashbrownAnthropic.stream.text()` passed on the first attempt in the 0.10 development checkout based on `71aeb062`. The root tool case stopped locally before any HTTP request. The adapter requires `type: "object"` for tool parameters and emitted `RUN_ERROR` for a root `anyOf`. The same union worked at the root of a structured response.

| Direct model      | Control | Root response | Required field | Array field | Root tool | Tool field |
| ----------------- | ------- | ------------- | -------------- | ----------- | --------- | ---------- |
| `claude-opus-5-5` | 3/3     | 6/6           | 6/6            | 6/6         | 0/1 local | 6/6        |

Use the U01 prompts above with a 60-second deadline, `max_tokens: 512` and the model's default thinking behavior. Request `book` three times for the control. For each supported union case, request `booking` three times and `book` three times. We checked the outgoing schema against `s.toJsonSchema()` and validated every live event with `EventSchemas.parse()`. All 27 streams reached `RUN_FINISHED`. After `s.parseAsync()`, every tag matched and each ID was the number `42`. Each wrapped tool stream contained one `lookup` call with matching start, argument and end IDs. No business tool ran.

The [Anthropic integration tests](../packages/anthropic/src/integration.spec.ts) use separate recordings for a [root response](../tools/testing/aimock/fixtures/recorded/anthropic-opus-5-5-streams-a-root-union-as-native-structured-output/anthropic.json) and a [wrapped tool call with a synthetic result](../tools/testing/aimock/fixtures/recorded/anthropic-opus-5-5-continues-after-a-wrapped-union-tool-call/anthropic.json). The continuation preserves the original string ID and links the result to the same tool call. Run `npx nx e2e anthropic` to replay offline and `npx nx test testing` to scan recordings. The initial recording attempt used Haiku's disabled thinking setting, which Opus 5.5 rejected with HTTP 400. We recorded again with the model default. Recording attempts are separate from the matrix.

## Bedrock on December 16, 2026

In `us-east-1`, `us.anthropic.claude-sonnet-4-6` accepted a root `anyOf` for structured responses. Bedrock rejected the same schema as the input to `lookup` with a `ValidationException` requiring an object. Putting the union in the required `request` field worked. Each wrapped tool request produced exactly one `lookup` call. No tool ran.

| Bedrock API                    | Control | Root response | Required field | Array field | Root tool | Tool field |
| ------------------------------ | ------- | ------------- | -------------- | ----------- | --------- | ---------- |
| `ConverseStream` via Hashbrown | 1/1     | 1/1           | 1/1            | 1/1         | 0/1       | 1/1        |
| `Converse` via AWS CLI         | 1/1     | 1/1           | 1/1            | 1/1         | 0/1       | 1/1        |

Each row counts one scored request per case. The first CLI control returned, but the local checker failed before validating the output. Only the repeat counts in the CLI row.

### Streaming through Hashbrown

Run the U01 cases through [`HashbrownBedrock.stream.text()`](../packages/bedrock/src/stream/text.fn.ts) with AWS SDK `@aws-sdk/client-bedrock-runtime` 3.1189.0. Use the verified profile via `fromIni()`, `maxAttempts: 1` and a 60-second deadline per request. Set `maxTokens: 96` and `temperature: 0` in `transformRequestOptions`. Keep automatic tool choice. Request `book` for the control and `booking` for the five union cases.

All events passed AG-UI `EventSchemas.parse()`. Five streams went from `RUN_STARTED` to `RUN_FINISHED`. Concatenate `TEXT_MESSAGE_CONTENT` deltas for responses and only `TOOL_CALL_ARGS` deltas for the wrapped tool, which also streamed prose. The tool call ID matched across start, arguments and end. Decoding the JSON and running `s.parseAsync()` preserved the requested tag and yielded numeric ID `42` in all five cases.

The root tool emitted `RUN_STARTED` followed by `RUN_ERROR`. Bedrock required `toolConfig.tools.0.toolSpec.inputSchema.json.type` to be `object`. The adapter preserved the supplied root `anyOf`.

### Full streaming matrix

In a separate run with the same adapter settings, we requested `book` three times for the control. For each union case below we requested `booking` three times, then `book` three times. We skipped the known root tool rejection.

| Streaming result | Control | Root response | Required field | Array field | Tool field |
| ---------------- | ------- | ------------- | -------------- | ----------- | ---------- |
| First pass       | 3/3     | 6/6           | 3/6            | 0/6         | 1/6        |
| Retries only     | —       | —             | 3/3            | 6/6         | 5/5        |
| Completed cases  | 3/3     | 6/6           | 6/6            | 6/6         | 6/6        |

Bedrock rate-limited 14 of the first 27 requests. Each produced `RUN_ERROR` with “Too many requests”. We retried only those cases, waiting six seconds before each retry. All 14 passed on the first retry. Across 41 requests, all 27 planned cases reached `RUN_FINISHED`, passed AG-UI event validation and produced the requested tag and numeric ID `42` through `s.parseAsync()`. Each of the six successful tool streams contained one `lookup` call with a matching ID across start, arguments and end.

### Nonstreaming CLI check

1. Build the U01 inputs above with the 0.10 development build. Pass them to [`createBedrockRequestOptions()`](../packages/bedrock/src/stream/bedrock-request.ts). Compare the parsed `outputConfig.textFormat.structure.jsonSchema.schema` or the tool's `toolSpec.inputSchema.json` with `s.toJsonSchema()`. All 11 local checks passed for the control and both tags in each union case. The adapter preserved both root unions.
2. After verifying the AWS account with STS, use `aws bedrock-runtime converse` with the approved profile, region and model above. Supply the generated request via `--cli-input-json` with `inferenceConfig` set to `{"maxTokens":96,"temperature":0}`. Keep automatic tool choice. Use `book` for the control and `booking` for each live union case.
3. Require `end_turn` for responses or `tool_use` with exactly one `lookup` for tools. Pass the decoded text or tool input through `s.parseAsync()`. All five successful cases preserved the requested tag and converted `"42"` to the number `42`.

### Bedrock Opus 5.5 access check

The U01 control requested `book` through `HashbrownBedrock.stream.text()` with `us.anthropic.claude-opus-5-5` in `us-east-1`. We used the streaming settings above with `maxTokens: 256` and omitted `temperature`.

The first attempt failed before activation. A regional service control policy blocked agreement discovery. After a scoped exception allowed the account administrator to list offers and create the agreement, its status changed from `NOT_AVAILABLE` to `PENDING` to `AVAILABLE`. Bedrock reported `AUTHORIZED`, available entitlement and region, and an `ACTIVE` US inference profile.

Both post-activation controls failed, including a retry after the propagation window. Each returned `RUN_ERROR` before any model output. Bedrock reported that Opus 5.5 was unavailable to this account and directed us to AWS Sales for [additional account-level access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html). We skipped the paced matrix. Bedrock Opus 5.5 remains a follow-up for 0.10.0. The release can proceed with the Sonnet 4.6 coverage above.

On December 16, 2026, both US and global cross-region profiles had zero applied tokens per minute in `us-east-1`. We requested 100,000 tokens per minute for each through AWS Support. Approval is pending. Once a route has a positive quota, repeat the control on that route before running the paced matrix.

## Regression coverage

- [Core cases](../packages/core/src/schema/union.spec.ts) cover U01 wire selection, U02 split and conflicting tags, U03 isolated attempts, U04 nested paths, U05 preview replacement and U07 library unions. [Custom schema tests](../packages/core/src/schema/custom.spec.ts) exercise cancellation and thrown errors. [Answer tests](../packages/core/src/schema/answer.spec.ts) check provisional previews, sibling selections and all branches failing.
- [U06 tool runtime](../packages/core/src/chat-runtime-tool-validation.spec.ts) checks one handler invocation, transformed values, the continuation and restore.
- [The synthetic fixture](../tools/testing/aimock/fixtures/tagged-union.json) and [worker test](../tools/conformance/provider/routes.spec.ts) compare the complete OpenAI request schemas with the originals and replay both protocols over SSE. [The browser test](../tools/conformance/specs/structured-output.spec.ts) sends the same delayed tag to each framework.
- Run `npx nx test core`, `npx nx test conformance` and `npx nx example-e2e conformance` for the deterministic cases. These commands do not require provider credentials.

## Local compatibility checks on December 16, 2026

We built all ten SDK packages from the development checkout based on `f13b185c`. The local tarballs still carry the 0.9.0 version from the manifests. These checks cover the proposed 0.10 changes. Repeat them with the final versioned packages before publishing.

- Installed all ten tarballs together in each of two fresh consumers with lifecycle scripts disabled. The first used React 18.0.0 with Angular 22.1.1, the second React 19.3.1 with Angular 22.3.3. Both used Node 24.18.0 and TypeScript 6.0.3. Both dependency trees resolved, all packages loaded and both production audits returned zero vulnerabilities. Both installs warned about `node-domexception@1.0.0` through the Google SDK.
- Compiled strict consumer examples with library checking enabled. Checked tags, transformed dates, numeric IDs, JSON tool arguments, parser values, both chat and completion APIs and the turn helpers. Executed both union branches in each consumer. No runtime export disappeared compared with 0.9.0. Review the [source migration](skillet-custom-schemas.md#move-structured-responses-from-09-to-010) for type and message changes.
- Ran the 104 Chromium cases twice, once against workspace builds and once against isolated hosts built from extracted packages. For the packed run, the only TypeScript path alias was the fixture harness. Both runs passed, including the delayed discriminator in each framework.
- The package builds, unit tests, API reports, browser budgets and site checks passed. See [bundle measurements](browser-bundles.md#skillet-development-measurements-on-december-16-2026). Neither framework exposes the four new `ɵ` helpers in its public signatures.
- Run `npx nx build-api-report core` and inspect `dist/reports/core-api-internals.json`. The [shared diagnostic rules](../tools/api/core-diagnostics.mts) recognize the repository’s `ɵ` prefix and list the existing private references by name and source file. Unexpected missing exports and misnamed internals fail the core report. This keeps the existing `s.HashbrownType` constructors compatible. Use `s.custom()` for new schema types. After generating all three reports, run `node --test tools/api/public-contracts.test.mjs`.
- The spec projects now pass `tsc --noEmit`. The remaining 43 React and 71 Angular diagnostics were resolved in the migration pass. Run `npx nx typecheck react` and `npx nx typecheck angular` to check the framework specs. Run `npx tsc --noEmit -p packages/core/tsconfig.spec.json` for core.
- Both the [React migration](../www/content/docs/react/migrations/v0-10.md) and [Angular migration](../www/content/docs/angular/migrations/v0-10.md) include an upgrade prompt. Run `npx nx check-docs-examples www` to compile the meeting forms and check the Angular template.

### What changed after refreshing against main?

At `db1c259d`, we repacked core, React and Angular locally and repeated both framework version checks above. Strict TypeScript, both union transforms and the browser bundles for `useChat` and `useStructuredChat` passed in both fresh consumers. We kept the peer ranges. The earlier ten-package audit and live provider observations belong to the earlier checkout.

The React and Angular Zod and ArkType recipes now embed the order lookup. The workbench imports Draft 7 and shows the Zod check separately so you can see why `ORD-1099` fails. When you pass the library schema directly to a 0.10 tool, Hashbrown validates it before calling your handler. The 104 browser conformance cases passed again against the workspace builds.

### How much does looking up the tag cost?

For a local comparison, send `JSON.stringify({ kind: 'case11', value: 'abcdefgh'.repeat(128) })` to the parser in 32-character chunks. Use 12 ordinary objects in declaration order, each with a literal `kind` from `case0` to `case11` and a streaming string `value`. Start with a fresh tree for each document. After each push pass the previous cache to `s.fromJsonAst()`. Assert the final value. Repeat with two objects and `case1`, then with one object and `case0` without a union.

After 100 warmups, we alternated package order across 11 batches of 100 documents. The median time per document in microseconds was 449 → 451 for one object, 458 → 450 for two branches and 544 → 451 for twelve branches, comparing 0.9.0 to the local build. The tag arrived first and selected the last alternative. These are illustrative timings for synchronous parsing on one machine. They exclude validation, network time and rendering.
