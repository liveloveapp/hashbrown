import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// Run after building the libraries and their API reports.
for (const framework of ['react', 'angular']) {
  test(`${framework} authored public signatures do not expose internal types`, () => {
    const report = readFileSync(
      `packages/${framework}/${framework}.api.md`,
      'utf8',
    );

    const leaks = report
      .split('\n')
      .filter(
        (line) =>
          !line.trimStart().startsWith('//') &&
          !/static ɵ(?:cmp|dir|fac):/.test(line) &&
          /ɵ/.test(line),
      );

    assert.deepEqual(leaks, []);
    assert.equal(report.includes('ae-forgotten-export'), false);
    assert.equal(report.includes('hashbrown-api-'), false);
    assert.match(report, /from '@hashbrownai\/core'/);
  });
}

test('core records private diagnostics separately and reports unexpected ones', () => {
  const report = readFileSync('packages/core/core.api.md', 'utf8');

  assert.doesNotMatch(
    report,
    /ae-(internal-missing-underscore|forgotten-export)/,
  );
  const diagnostics = JSON.parse(
    readFileSync('dist/reports/core-api-internals.json', 'utf8'),
  );
  assert.ok(diagnostics.some((line) => line.includes('ɵstructuredChat')));
  assert.ok(diagnostics.some((line) => line.includes('HashbrownTypeCtor')));
});

test('core public signatures use the public Chat namespace', () => {
  const report = readFileSync('packages/core/core.api.md', 'utf8');

  assert.equal(
    /Chat_\d+/.test(report),
    false,
    'Public signatures must not refer to a private Chat namespace',
  );
});

test('published Chat and component schemas have usable public contracts', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hashbrown-public-contracts-'));
  const filename = join(directory, 'consumer.ts');
  writeFileSync(
    filename,
    `
import type { ComponentType } from 'react';
import type { InputSignal, Type } from '@angular/core';
import { Chat, s } from '@hashbrownai/core';
import type { AnthropicToolConfiguration } from '@hashbrownai/anthropic';
const toolConfig: AnthropicToolConfiguration<{name: 'search'; limit: number} | {name: 'search'; enabled: boolean}> = {limit: 3};
// @ts-expect-error The adapter supplies tool names.
const invalidToolConfig: AnthropicToolConfiguration<{name: 'search'; limit: number}> = {name: 'search', limit: 3};
void [toolConfig, invalidToolConfig];
// @ts-expect-error Reducer-owned messages are not part of the public Chat namespace.
type InternalMessage = Chat.Internal.Message;
// @ts-expect-error Internal conversions are not a public API.
const helpers = Chat.helpers;
declare const publicMessage: Chat.AnyMessage;
declare const apiMessage: Chat.Api.Message;
void [publicMessage, apiMessage, helpers];
import {
  exposeComponent as exposeReact, exposeMarkdown as markdownReact,
  type ExposedMarkdownComponentProps, type ToolOptionsWithStandardSchema,
  createProseNodeRenderers,
} from '@hashbrownai/react';
import {
  exposeComponent as exposeAngular, exposeMarkdown as markdownAngular,
  type ExposedMarkdownComponent,
} from '@hashbrownai/angular';

declare const standardOptions: ToolOptionsWithStandardSchema<'lookup', s.StandardJSONSchemaV1<string, string>, number>;
createProseNodeRenderers({ heading: ({node}) => {
  const heading: 'heading' = node.type;
  // @ts-expect-error A heading renderer does not receive link nodes.
  const link: 'link' = node.type;
  return heading;
} });
void standardOptions;
declare const reactComponent: ComponentType<{ title: string; count: number }>;
exposeReact(reactComponent, { name: 'Card', description: 'Card', props: { title: s.string('Title'), count: s.number('Count') } });
// @ts-expect-error Schema must match the component prop.
exposeReact(reactComponent, { name: 'Card', description: 'Card', props: { title: s.number('Count') } });
declare const angularComponent: Type<{ title: InputSignal<string>; count: InputSignal<number> }>;
exposeAngular(angularComponent, { description: 'Card', input: { title: s.string('Title'), count: s.number('Count') } });
// @ts-expect-error Schema must match the signal input.
exposeAngular(angularComponent, { description: 'Card', input: { title: s.number('Count') } });
const reactMarkdown: ComponentType<ExposedMarkdownComponentProps> = markdownReact().component;
const angularMarkdown: Type<ExposedMarkdownComponent> = markdownAngular().component;
const props: ExposedMarkdownComponentProps = { children: { complete: false, partialValue: 'hello' } };
declare const instance: ExposedMarkdownComponent;
const text: string | undefined = instance.children()?.value;
// @ts-expect-error Renderer configuration is not a model-controlled prop.
const invalid: ExposedMarkdownComponentProps = { caret: true };
void [reactMarkdown, angularMarkdown, props, text, invalid];
`,
  );

  try {
    const program = ts.createProgram([filename], {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      paths: {
        '@hashbrownai/core': [resolve('dist/packages/core/index.d.ts')],
        '@hashbrownai/anthropic': [
          resolve('dist/packages/anthropic/src/index.d.ts'),
        ],
        '@hashbrownai/react': [resolve('dist/packages/react/index.d.ts')],
        '@hashbrownai/angular': [
          resolve('dist/packages/angular/types/hashbrownai-angular.d.ts'),
        ],
        react: [resolve('node_modules/@types/react/index.d.ts')],
        '@angular/core': [
          resolve('node_modules/@angular/core/types/core.d.ts'),
        ],
      },
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);

    assert.equal(
      ts.formatDiagnostics(diagnostics, {
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => process.cwd(),
        getNewLine: () => '\n',
      }),
      '',
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
