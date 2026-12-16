import type { File, Points, Section } from './workbench-source-excerpts';

/** Highlight the model-facing node separately from application-owned renderer options. */
export function exposeMarkdownExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const runtime = file('runtime/workbench-expose-markdown.ts');
  const run = file('runtime/workbench-scripted-run.ts');
  return {
    prompt: run('Send the question', 'store.send('),
    component: sdk(
      'Configure the Markdown renderer',
      'exposeMarkdown({',
      react ? '.component,' : '});',
      'exposeMarkdown({',
      'citations: true',
    ),
    parse: runtime(
      'Project the streamed prop',
      'const definition = markdownComponent',
      's.fromJsonAst',
      'stream = push',
      's.fromJsonAst',
    ),
    marker: runtime(
      'Stream the reference',
      'const chunks =',
      '] as const;',
      'with a receipt.',
    ),
    definition: runtime(
      'Complete the definition',
      'const chunks =',
      '] as const;',
      '[^policy]:',
    ),
    render: react
      ? sdk(
          'Render the children node',
          '<Markdown>',
          'role="status"',
          '<Markdown>',
        )
      : sdk(
          'Render the children node',
          '<ng-container',
          '/>',
          '[ngComponentOutletInputs]',
        ),
    cancel: run(
      'Stop the stream',
      'const stop =',
      "store.settle('cancelled')",
      'clearTimeout',
      "store.settle('cancelled')",
    ),
    error: run(
      'Handle parser errors',
      '} catch {',
      "store.settle('error')",
      "store.settle('error')",
    ),
  };
}
