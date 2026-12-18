/** One pickup input and the displayed output from each schema. */
export interface PickupComparison {
  readonly label: string;
  readonly skillet: string;
  readonly zod: string;
  readonly ark: string;
}

/** Only the comparisons available at this point in the recording. */
export interface SchemaInteropResult {
  readonly kind: 'schema-interop';
  readonly stage: 'schema' | 'validate' | 'policy' | 'parse' | 'transform';
  readonly rows: readonly PickupComparison[];
}

/** The only exposed prop plus the stage of this scripted component stream. */
export interface ExposeMarkdownResult {
  readonly kind: 'expose-markdown';
  readonly stage: 'component' | 'parse' | 'marker' | 'definition';
  readonly children: {
    readonly partialValue: string;
    readonly value: string;
    readonly complete: boolean;
  };
}

const pickupChecks = [
  ['schema', '9 to 11 a.m.', '120 min', '120 min', '120 min'],
  ['validate', '9 to 9 a.m.', 'Invalid end', 'Invalid end', 'Invalid end'],
  ['policy', 'Same instant', 'Invalid end', 'Invalid end', 'Invalid end'],
  ['parse', 'No offset', 'Rejected', 'Rejected', 'Local time'],
  ['transform', '.1234Z', 'Rejected', '123 ms', '123 ms'],
] as const;

/** Reject out-of-order, premature or mismatched rows in a recording. */
export function isSchemaInteropResult(
  input: unknown,
): input is SchemaInteropResult {
  if (
    !input ||
    typeof input !== 'object' ||
    !('kind' in input) ||
    input.kind !== 'schema-interop' ||
    !('stage' in input) ||
    !('rows' in input) ||
    !Array.isArray(input.rows)
  )
    return false;
  const rows: unknown[] = input.rows;
  const index = pickupChecks.findIndex(([stage]) => stage === input.stage);
  return (
    index >= 0 &&
    rows.length === index + 1 &&
    pickupChecks
      .slice(0, index + 1)
      .every(([, label, skillet, zod, ark], i) => {
        const row = rows[i];
        return (
          !!row &&
          typeof row === 'object' &&
          'label' in row &&
          row.label === label &&
          'skillet' in row &&
          row.skillet === skillet &&
          'zod' in row &&
          row.zod === zod &&
          'ark' in row &&
          row.ark === ark
        );
      })
  );
}

/** Validate the node before handing a recorded value to the exposed renderer. */
export function isExposeMarkdownResult(
  input: unknown,
): input is ExposeMarkdownResult {
  if (
    !input ||
    typeof input !== 'object' ||
    !('kind' in input) ||
    input.kind !== 'expose-markdown' ||
    !('stage' in input) ||
    !('children' in input)
  )
    return false;
  const node = input.children;
  return (
    !!node &&
    typeof node === 'object' &&
    'value' in node &&
    typeof node.value === 'string' &&
    node.value.length <= 512 &&
    'partialValue' in node &&
    node.partialValue === node.value &&
    'complete' in node &&
    node.complete === (input.stage === 'definition') &&
    (input.stage === 'component'
      ? node.value === 'Returns'
      : input.stage === 'parse' ||
        input.stage === 'marker' ||
        input.stage === 'definition')
  );
}

/** Serializable evidence for the two pickup windows, without live Date objects. */
export interface CustomSchemaResult {
  readonly kind: 'custom-schema';
  readonly stage: 'schema' | 'parse' | 'transform' | 'validate';
  readonly instructions: string;
  readonly start: string;
  readonly utc: string;
  readonly issue: string;
}

/** Only the completed pickup has a Date and only the retry has an issue. */
export function isCustomSchemaResult(
  value: unknown,
): value is CustomSchemaResult {
  if (
    !value ||
    typeof value !== 'object' ||
    !('kind' in value) ||
    value.kind !== 'custom-schema' ||
    !('stage' in value) ||
    !('instructions' in value) ||
    !('start' in value) ||
    !('utc' in value) ||
    !('issue' in value)
  )
    return false;
  const complete = value.stage === 'transform' || value.stage === 'validate';
  return (
    (complete || value.stage === 'schema' || value.stage === 'parse') &&
    value.instructions ===
      (complete
        ? 'The box will be on the front porch.'
        : value.stage === 'parse'
          ? 'The box will be'
          : '') &&
    value.start === (complete ? '2026-12-18T09:00:00-08:00' : '') &&
    value.utc === (complete ? '2026-12-18T17:00:00.000Z' : '') &&
    value.issue ===
      (value.stage === 'validate'
        ? 'Choose an end time after the start time.'
        : '')
  );
}
