import { s } from '@hashbrownai/core';
import { z } from 'zod';
import { pickup, pickupJson } from './workbench-custom-schema';
import type {
  PickupComparison,
  SchemaInteropResult,
} from './workbench-local-script-results';
import type { TurnEvidence } from './workbench-result-steps';
export {
  isSchemaInteropResult,
  type SchemaInteropResult,
} from './workbench-local-script-results';

const sameTime = { ...pickupJson, end: '2026-12-18T17:00:00Z' };
const noTime = { ...pickupJson, end: pickupJson.start };
const localTime = '2026-12-18T09:00:00';
const fraction = '2026-12-18T09:00:00.1234Z';

// Keep ArkType out of the shared player and load it only for a Live run.
async function createComparisons() {
  const { type } = await import('arktype');
  const timestamp = z.iso
    .datetime({ offset: true })
    .transform((text) => new Date(text));
  const zodPickup = z
    .strictObject({
      instructions: z.string(),
      start: timestamp,
      end: timestamp,
    })
    .refine(({ start, end }) => end > start, {
      path: ['end'],
      message: 'Choose an end time after the start time.',
    });

  const arkPickup = type({
    '+': 'reject',
    instructions: 'string',
    start: 'string.date.iso.parse',
    end: 'string.date.iso.parse',
  }).narrow(
    ({ start, end }, ctx) =>
      end > start ||
      ctx.reject({
        relativePath: ['end'],
        message: 'Choose an end time after the start time.',
      }),
  );

  const windows = [pickup, zodPickup, arkPickup] as const;
  const timestamps = [
    s.dateTime('Start'),
    timestamp,
    type('string.date.iso.parse'),
  ] as const;
  async function compareWindow(
    label: string,
    json: s.InferSchemaInput<typeof pickup>,
  ): Promise<PickupComparison> {
    const [skillet, zod, ark] = await Promise.all(
      windows.map(async (schema) => {
        const result = await s.parseAsync(schema, json);
        if (!result.success) {
          if (result.issues[0]?.path[0] !== 'end')
            throw new Error('Unexpected pickup issue.');
          return 'Invalid end';
        }
        const { start, end } = result.value;
        return (end.getTime() - start.getTime()) / 60_000 + ' min';
      }),
    );
    return { label, skillet, zod, ark };
  }

  async function compareTimestamp(
    label: string,
    text: string,
  ): Promise<PickupComparison> {
    const [skillet, zod, ark] = await Promise.all(
      timestamps.map(async (schema) => {
        const result = await s.parseAsync(schema, text);
        if (!result.success) return 'Rejected';
        return text === localTime
          ? 'Local time'
          : result.value.getUTCMilliseconds() + ' ms';
      }),
    );
    return { label, skillet, zod, ark };
  }

  return { compareWindow, compareTimestamp };
}

/** Run one case per step. Replaying a capture only reads its saved rows. */
export async function* schemaInteropFrames(): AsyncGenerator<SchemaInteropResult> {
  const { compareWindow, compareTimestamp } = await createComparisons();
  const kind = 'schema-interop';
  const valid = await compareWindow('9 to 11 a.m.', pickupJson);
  yield { kind, stage: 'schema', rows: [valid] };
  const zero = await compareWindow('9 to 9 a.m.', noTime);
  yield { kind, stage: 'validate', rows: [valid, zero] };
  const equal = await compareWindow('Same instant', sameTime);
  const checked = [valid, zero, equal];
  yield { kind, stage: 'policy', rows: checked };
  const local = await compareTimestamp('No offset', localTime);
  yield { kind, stage: 'parse', rows: [...checked, local] };
  const precise = await compareTimestamp('.1234Z', fraction);
  yield { kind, stage: 'transform', rows: [...checked, local, precise] };
}

const comparisons = {
  schema: [
    'Checks the pickup window',
    'Each schema turns the timestamp strings into dates. The window lasts two hours.',
    pickupJson,
  ],
  validate: [
    'Ends at 9 a.m.',
    'All three validators put the issue on end when both timestamps are identical.',
    noTime,
  ],
  policy: [
    'Compares two offsets',
    '9 a.m. Pacific and 17:00 UTC are the same instant on December 18. Comparing dates catches this too.',
    sameTime,
  ],
  parse: [
    'Leaves off the offset',
    'Skillet and this Zod schema require an offset. ArkType accepts the string as local time.',
    localTime,
  ],
  transform: [
    'Keeps millisecond precision',
    'Skillet rejects the extra digit. The dates returned by Zod and ArkType retain 123 milliseconds.',
    fraction,
  ],
} as const;

/** Associate each input and its three actual results with the matching source. */
export function schemaInteropSteps({ frames, add, framework }: TurnEvidence) {
  for (const item of frames) {
    const { kind, release: result } = item.frame;
    if (result?.kind !== 'schema-interop') continue;
    if (kind === 'complete') {
      add(
        item,
        'render',
        'Renderer',
        'Compares the results',
        framework +
          ' shows the three pickup checks followed by two individual timestamp checks.',
        undefined,
        { label: 'Pickup comparison', data: result.rows },
      );
    }
    if (kind !== 'parsed') continue;
    const [title, description, input] = comparisons[result.stage];
    add(item, result.stage, 'Hashbrown', title, description, undefined, {
      label: 'Pickup comparison',
      data: { input, output: result.rows.at(-1) },
    });
  }
}
