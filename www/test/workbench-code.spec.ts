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
  s, HttpTransport, createHttpTransport, decodeDecision, groupServerToolCalls, Chat, SubagentRun,
  markdownComponent, collectTurnSources, collectTurnAttributions,
  groupTurns, experimental_chrome,
} from '@hashbrownai/core';
import {
  ${react ? 'useTool, useUiChat, useChat, useStructuredChat, useJsonParser, ProseRenderer' : 'createTool, uiChatResource, chatResource, structuredChatResource, injectJsonParser'},
  exposeComponent, exposeMarkdown,
} from '@hashbrownai/${react ? 'react' : 'angular'}';
${react ? '' : 'import {computed, input, signal} from "@angular/core";'}

type Plan = {title: string; steps: string[]};
${react ? 'function SummaryCard(props: Plan) {return <p>{props.title}</p>}' : 'class SummaryCard {readonly title = input.required<string>(); readonly steps = input.required<string[]>();}'}
const url = '/api/chat';
${code('http-retries', 'policy')}
${code('tools', 'component')}

function debug() {
  const logResponse = (status: number, url: string) => {};
  ${code('debugging', 'response')}
}
function dispatch(response: unknown, plan: Plan) {
  const schema = s.object('Route', {
    route: s.enumeration('Action', ['outline', 'record', 'clarify']),
  });
  const outline = (plan: Plan) => plan.title;
  const recordDemo = (plan: Plan) => plan.title;
  ${code('agent-decisions', 'decision')}
  ${code('agent-decisions', 'handler')}
}
const planSchema = s.object('Plan', {title: s.string('Title')});
declare function validatePlan(input: unknown): Plan;
declare function reportError(error: unknown): void;
${react ? 'function Preview(assistant: {json: string}) { const chat = useChat({system: "Return JSON", transport});' : 'class Preview { readonly assistant = signal({json: ""}); readonly chat = chatResource({system: "Return JSON", transport});'}
  ${code('json-parser', 'parse')}
  ${react ? 'function check() {' : 'check() {'}
    ${code('json-parser', 'render')}
  }
  ${react ? 'function validate() {' : 'validate() {'}
    ${code('json-parser', 'validate')}
  }
}

${component}
  ${react ? 'const readPlan = () => ({plan:null, revision:0});' : 'readonly plan = signal({plan:null, revision:0});'}
  ${code('tools', 'call')}
  ${code('tools', 'continuation')}
}
type Selection = ${react ? "import('@hashbrownai/react').UseUiDecisionCandidatesResult" : "import('@hashbrownai/angular').UiDecisionResourceCandidatesRef"};
function selectedConfidence(this: {selection: Selection}, selection: Selection): number | null {
  ${code('ui-selection', 'decision')}
  return confidence;
}

function orders(message: Chat.AnyMessage, messages: Chat.AnyMessage[]) {
  if (message.role !== 'assistant') return;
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
  ${code('prose', 'request')}
  ${react ? 'const showReference = () => {}; const message = {content:""}; return (' + code('prose', 'render') + ');' : ''}
}
function local() {
  ${code('local-models', 'request')}
}`;
}

for (const react of [true, false]) {
  const sdk = react ? 'React' : 'Angular';

  test(sdk + ' shows a read-only ordered list for PlanReading', () => {
    const { reading } = teachingExamples('ui-chatbot', react);

    const code = reading?.code;

    expect(code).toContain('<ol>');
    expect(code).toContain('<li');
    expect(code).not.toContain('<button');
  });

  test(sdk + ' reads HTTP status inside the fetch callback', () => {
    const { response } = teachingExamples('debugging', react);

    const highlight = response?.code.split('\n')[response.start - 1];

    expect(response?.code).toContain('fetchImpl');
    expect(highlight).toContain('status');
    expect(response?.code).toContain('return response');
  });

  test(
    sdk + ' separates source completion from parser completion and validation',
    () => {
      const { render, validate } = teachingExamples('json-parser', react);

      const source = render?.code;
      const validation = validate?.code;

      expect(source).toContain('lastRunFinishReason');
      expect(source).toContain("'stop'");
      expect(validation).toContain(source);
      expect(validation).toContain('parserState');
      expect(validation).toContain(
        react ? 'JSON.parse(json)' : 'JSON.parse(this.json())',
      );
      expect(validation).toContain('validatePlan');
    },
  );

  test(sdk + ' shows the routing threshold before dispatching', () => {
    const { handler } = teachingExamples('agent-decisions', react);

    const code = handler?.code;

    expect(code).toContain('0.75');
    expect(code).toContain('clarify');
    expect(code).toContain('decision.value.route');
  });
}

test('teaching code type-checks against the current SDKs', () => {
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
      const { response, partialTitle, firstStep, parse, render } =
        teachingExamples(lesson, react);

      if (lesson !== 'local-models') {
        expect(response?.code).toContain('message.preview');
        expect(partialTitle?.code).toContain('message.preview');
      }
      if (lesson === 'streaming') {
        expect(firstStep?.code).toContain('message.preview');
      }
      expect(parse?.code).toContain('message.preview');
      expect(render?.code).not.toContain('message.content');
    }
  });
}
