import type { File, Points, Section } from './workbench-source-excerpts';

/** Follow the actual stream boundaries and the lookup's independent account check. */
export function schemaInteropExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const runtime = file('runtime/workbench-schema-interop.ts');
  const run = file('runtime/workbench-scripted-run.ts');
  return {
    prompt: run('Send the question', 'store.send('),
    schema: runtime(
      'Import Draft 7',
      'const order = z',
      's.fromJsonSchema',
      'const draft =',
      's.fromJsonSchema',
    ),
    parse: runtime(
      'Read a partial argument',
      'const start = push',
      'const partial = resolve',
    ),
    validate: runtime(
      'Validate the complete object',
      'const end = push',
      'lookup.validate(parsed.value)',
      'const parsed =',
      'lookup.validate(parsed.value)',
    ),
    handler: runtime(
      'Check the original refinement',
      'function handleOrder',
      'return tool(',
      'order.safeParse',
      'return tool(',
    ),
    policy: runtime(
      'Reject another account’s order',
      'const other =',
      'Unexpected order access.',
      'lookup.validate(other)',
      'handleOrder(other',
    ),
    render: sdk(
      'Render the lookup result',
      '</dl>',
      'Lookup skipped.',
      react ? 'result.decision' : 'order.decision',
      'Lookup skipped.',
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
