import type { File, Points, Section } from './workbench-source-excerpts';

/** Link the pickup comparison to the three validators and the timestamp checks. */
export function schemaInteropExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const runtime = file('runtime/workbench-schema-interop.ts');
  const run = file('runtime/workbench-scripted-run.ts');
  return {
    prompt: run('Send the question', 'store.send('),
    schema: file('runtime/workbench-custom-schema.ts')(
      'Define the Skillet pickup',
      'export const pickup',
      '});',
      's.custom',
      'end: s.dateTime',
    ),
    validate: runtime(
      'Refine the window with Zod',
      'const timestamp = z',
      "path: ['end']",
      '.refine',
      "path: ['end']",
    ),
    policy: runtime(
      'Compare dates with ArkType',
      'const arkPickup = type',
      "relativePath: ['end']",
      '.narrow',
      "relativePath: ['end']",
    ),
    parse: runtime(
      'Check each timestamp',
      'async function compareTimestamp',
      'return { label, skillet',
      'await s.parseAsync(schema, text)',
    ),
    transform: runtime(
      'Read the milliseconds',
      'async function compareTimestamp',
      'return { label, skillet',
      'getUTCMilliseconds',
    ),
    render: sdk(
      'Display each comparison',
      react ? 'result.rows.map' : '@for (row of result().rows',
      'row.ark',
      'row.skillet',
      'row.ark',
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
