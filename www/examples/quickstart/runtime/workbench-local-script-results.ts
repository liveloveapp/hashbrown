/** The imported shape, completed lookup and independent ownership check. */
export interface SchemaInteropResult {
  readonly kind: 'schema-interop';
  readonly stage: 'schema' | 'parse' | 'validate' | 'handler' | 'policy';
  readonly orderId: string;
  readonly decision: string;
  readonly blocked: string;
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

/** Reject mismatched or premature results in an imported recording. */
export function isSchemaInteropResult(
  input: unknown,
): input is SchemaInteropResult {
  if (
    !input ||
    typeof input !== 'object' ||
    !('kind' in input) ||
    input.kind !== 'schema-interop' ||
    !('stage' in input) ||
    !('orderId' in input) ||
    !('decision' in input) ||
    !('blocked' in input)
  )
    return false;
  switch (input.stage) {
    case 'schema':
      return (
        input.orderId === '' && input.decision === '' && input.blocked === ''
      );
    case 'parse':
      return (
        input.orderId === 'ORD-' &&
        input.decision === '' &&
        input.blocked === ''
      );
    case 'validate':
      return (
        input.orderId === 'ORD-1041' &&
        input.decision === '' &&
        input.blocked === ''
      );
    case 'handler':
    case 'policy':
      return (
        input.orderId === 'ORD-1041' &&
        input.decision === 'Eligible for return' &&
        input.blocked === (input.stage === 'policy' ? 'ORD-1099' : '')
      );
    default:
      return false;
  }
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
