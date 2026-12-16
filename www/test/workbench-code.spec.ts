import { join } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { repoRoot } from '../src/lib/repo-root';
import { teachingExamples } from '../src/lib/workbench-code';
import type { WorkbenchLessonId } from '../src/components/workbench/workbench-lessons';
import type { SourceFocus } from '../examples/quickstart/runtime/workbench-source-focus';

// Join the exact snippets as a reader would. Only the surrounding app state,
// component signatures and imports are supplied by this fixture.
function consumer(react: boolean) {
  const code = (lesson: WorkbenchLessonId, focus: SourceFocus) => {
    const snippet = teachingExamples(lesson, react)[focus];
    if (!snippet) throw new Error('Missing ' + lesson + ' ' + focus);
    return snippet.code;
  };
  const component = react ? 'function App() {' : 'class App {';
  return `
import {
  s, HttpTransport, groupServerToolCalls, Chat, SubagentRun,
  markdownComponent, collectTurnSources, collectTurnAttributions,
  groupTurns, experimental_chrome,
} from '@hashbrownai/core';
import {
  ${react ? 'useTool, useUiChat, useChat, useStructuredChat, ProseRenderer' : 'createTool, uiChatResource, chatResource, structuredChatResource'},
  exposeComponent, exposeMarkdown,
} from '@hashbrownai/${react ? 'react' : 'angular'}';
${react ? '' : 'import {input, signal} from "@angular/core";'}

type Plan = {title: string; steps: string[]};
${react ? 'function SummaryCard(props: Plan) {return <p>{props.title}</p>}' : 'class SummaryCard {readonly title = input.required<string>(); readonly steps = input.required<string[]>();}'}
const url = '/api/chat';
${code('http-retries', 'policy')}
${code('tools', 'component')}

${component}
  ${react ? 'const readPlan = () => ({plan:null, revision:0});' : 'readonly plan = signal({plan:null, revision:0});'}
  ${code('tools', 'call')}
  ${code('tools', 'continuation')}
}
function orders(calls: Chat.ServerToolCall[], messages: Chat.AnyMessage[]) {
  ${code('tool-grouping', 'handler')}
  for(const row of rows) {
    const showFailure = (id: string, message?: string) => {};
    ${code('tool-grouping', 'response')}
  }
  ${code('sources-attribution', 'citation')}
}
function replies(messages: Chat.AnyMessage[], runs: SubagentRun[]) {
  ${code('subagents', 'handler')}
}
${code('structured-output', 'schema')}
${react ? 'function Structured() {' : 'class Structured {'}
  ${code('structured-output', 'request')}
}
function markdown() {
  ${code('expose-markdown', 'component')}
  ${code('expose-markdown', 'parse')}
}
${react ? 'function Prose() {' : 'class Prose {'}
  ${code('prose', 'markdown')}
  ${react ? 'const showReference = () => {}; const message = {content:""}; return (' + code('prose', 'render') + ');' : ''}
}
function local() {
  ${code('local-models', 'request')}
}`;
}

test('the Tools and returns teaching code type-checks against the current SDKs', () => {
  const root = repoRoot();
  const files = new Map([
    [join(root, 'ReactExample.tsx'), consumer(true)],
    [join(root, 'AngularExample.tsx'), consumer(false)],
  ]);
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    types: ['react'],
    jsx: ts.JsxEmit.ReactJSX,
    paths: {
      '@hashbrownai/core': [join(root, 'packages/core/src/index.ts')],
      '@hashbrownai/react': [join(root, 'packages/react/src/index.ts')],
      '@hashbrownai/angular': [
        join(root, 'packages/angular/src/public_api.ts'),
      ],
    },
  };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  host.readFile = (path) => files.get(path) ?? read(path);

  const program = ts.createProgram([...files.keys()], options, host);
  const diagnostics = [...files.keys()].flatMap((path) => {
    const source = program.getSourceFile(path);
    if (!source) throw new Error('Fixture not loaded: ' + path);
    return [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ];
  });

  expect(ts.formatDiagnostics(diagnostics, host)).toBe('');
}, 30000);

for (const react of [true, false]) {
  test(`${react ? 'React' : 'Angular'} structured teaching snippets read the streamed preview`, () => {
    const lessons = [
      'structured-output',
      'schemas',
      'streaming',
      'local-models',
    ] as const;

    for (const lesson of lessons) {
      const { parse, render } = teachingExamples(lesson, react);

      expect(parse?.code).toContain('message.preview');
      expect(render?.code).not.toContain('message.content');
    }
  });
}
