import { create, push, resolve } from '@cacheplane/json-stream';
import { s } from '@hashbrownai/core';
import { z } from 'zod';
import type { SchemaInteropResult } from './workbench-local-script-results';
import type { TurnEvidence } from './workbench-result-steps';
export {
  isSchemaInteropResult,
  type SchemaInteropResult,
} from './workbench-local-script-results';

const order = z
  .strictObject({
    orderId: z.string().regex(/^ORD-[0-9]+$/),
  })
  .refine(({ orderId }) => orderId === 'ORD-1041', 'Not your order');

const draft = z.toJSONSchema(order, { target: 'draft-7' });
const lookup = s.fromJsonSchema(draft);

function checkReturn(orderId: string) {
  return orderId === 'ORD-1041' ? 'Eligible for return' : 'Order unavailable';
}

function handleOrder(input: unknown, tool: (id: string) => string) {
  const checked = order.safeParse(input);
  if (!checked.success) return;
  return tool(checked.data.orderId);
}

/** Stream a valid ID, then try another well-formed ID outside this account. */
export function* schemaInteropFrames(
  tool: (id: string) => string = checkReturn,
): Generator<SchemaInteropResult> {
  const initial: SchemaInteropResult = {
    kind: 'schema-interop',
    stage: 'schema',
    orderId: '',
    decision: '',
    blocked: '',
  };
  yield initial;
  const start = push(create(), '{"orderId":"ORD-');
  const partial = resolve(start);
  if (
    !partial ||
    typeof partial !== 'object' ||
    !('orderId' in partial) ||
    typeof partial.orderId !== 'string'
  )
    throw new Error('Expected an order ID prefix.');
  yield { ...initial, stage: 'parse', orderId: partial.orderId };

  const end = push(start, '1041"}');
  const parsed = s.fromJsonAst(lookup, end).result;
  if (!end.complete || parsed.state !== 'match')
    throw new Error('Invalid order arguments.');
  lookup.validate(parsed.value);
  const input = parsed.value;
  if (
    !input ||
    typeof input !== 'object' ||
    !('orderId' in input) ||
    typeof input.orderId !== 'string'
  )
    throw new Error('Missing validated ID.');
  const valid: SchemaInteropResult = {
    ...initial,
    stage: 'validate',
    orderId: input.orderId,
  };
  yield valid;

  const decision = handleOrder(parsed.value, tool);
  if (!decision) throw new Error('Order unavailable.');
  yield { ...valid, stage: 'handler', decision };

  const other = { orderId: 'ORD-1099' };
  lookup.validate(other);
  if (handleOrder(other, tool) !== undefined)
    throw new Error('Unexpected order access.');
  yield { ...valid, stage: 'policy', decision, blocked: other.orderId };
}

/** Show the boundary between structural validation and application policy. */
export function schemaInteropSteps({ frames, add, framework }: TurnEvidence) {
  for (const item of frames) {
    const { kind, release: result } = item.frame;
    if (result?.kind !== 'schema-interop') continue;
    if (kind === 'complete') {
      add(
        item,
        'render',
        'Renderer',
        'Shows the return decision',
        framework +
          ' keeps the authorized result separate from the rejected lookup.',
        undefined,
        { label: 'Order result', data: result },
      );
    }
    if (kind !== 'parsed') continue;
    switch (result.stage) {
      case 'schema':
        add(
          item,
          'schema',
          'Hashbrown',
          'Imports Draft 7',
          'Skillet imports the required orderId field and its pattern. The account check stays in Zod.',
          undefined,
          { label: 'JSON Schema', data: draft },
        );
        break;
      case 'parse':
        add(
          item,
          'parse',
          'Browser',
          'Receives a partial ID',
          'The parser can read a prefix. The lookup waits for complete arguments.',
          undefined,
          { label: 'Partial arguments', data: { orderId: result.orderId } },
        );
        break;
      case 'validate':
        add(
          item,
          'validate',
          'Hashbrown',
          'Validates the shape',
          'The complete object matches the imported schema. That says nothing about who owns the order.',
          undefined,
          { label: 'Validated arguments', data: { orderId: result.orderId } },
        );
        break;
      case 'handler':
        add(
          item,
          'handler',
          'Browser',
          'Checks ownership',
          'The original Zod refinement accepts ORD-1041 before the application calls the lookup.',
          undefined,
          { label: 'Lookup result', data: result.decision },
        );
        break;
      case 'policy':
        add(
          item,
          'policy',
          'Browser',
          'Rejects another order',
          'ORD-1099 matches the same pattern but fails the account check. The tool never receives it.',
          undefined,
          { label: 'Rejected arguments', data: { orderId: result.blocked } },
        );
        break;
    }
  }
}
