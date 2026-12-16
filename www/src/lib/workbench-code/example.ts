import type { SourceFocus } from '../../../examples/quickstart/runtime/workbench-source-focus';

/** A lesson-sized example and the lines emphasized at one moment in the run. */
export interface Example {
  code: string;
  language: 'typescript' | 'tsx' | 'html' | 'markdown';
  start: number;
  end: number;
}

/** One snippet per teaching point, shared by recorded and live steps. */
export type Examples = Partial<Record<SourceFocus, Example>>;

/** Bind emphasis to a token in the example so edits cannot silently strand a highlight. */
export function example(
  code: string,
  from?: string,
  through = from,
  language: Example['language'] = 'typescript',
): Example {
  const lines = code.split('\n');
  const start = from ? lines.findIndex((line) => line.includes(from)) : 0;
  const end = through
    ? lines.findIndex((line, i) => i >= start && line.includes(through))
    : start;
  if (start < 0 || end < start || lines.length > 15)
    throw new Error('Invalid teaching example: ' + code);
  return { code, language, start: start + 1, end: end + 1 };
}

/** Choose JSX or an Angular template for the current renderer. */
export function template(
  react: boolean,
  jsx: string,
  html: string,
  from?: string,
) {
  return example(react ? jsx : html, from, from, react ? 'tsx' : 'html');
}
