import { create, push } from '@cacheplane/json-stream';
import { s } from '@hashbrownai/core';
import type { CustomSchemaResult } from './workbench-local-script-results';
import type { TurnEvidence } from './workbench-result-steps';
export type { CustomSchemaResult } from './workbench-local-script-results';

/** Compare the transformed dates and attach the issue to the editable end field. */
export const pickup = s.custom({
  schema: s.streaming.object('Package pickup', {
    instructions: s.streaming.string('Instructions for the driver'),
    start: s.dateTime('Start of the pickup window with UTC offset'),
    end: s.dateTime('End of the pickup window with UTC offset'),
  }),
  validate({ start, end }, ctx) {
    if (end <= start) {
      ctx.addIssue({
        path: ['end'],
        message: 'Choose an end time after the start time.',
      });
    }
  },
});

/** The original two-hour request shared by the pickup lessons. */
export const pickupJson = {
  instructions: 'The box will be on the front porch.',
  start: '2026-12-18T09:00:00-08:00',
  end: '2026-12-18T11:00:00-08:00',
} as const;

/** Parse a partial instruction, then check two complete windows locally. */
export async function* customSchemaFrames(): AsyncGenerator<CustomSchemaResult> {
  const initial: CustomSchemaResult = {
    kind: 'custom-schema',
    stage: 'schema',
    instructions: '',
    start: '',
    utc: '',
    issue: '',
  };
  yield initial;
  const stream = push(create(), '{"instructions":"The box will be');
  const preview = s.fromJsonAst(pickup, stream).result;
  if (preview.state !== 'match') throw new Error('Missing pickup preview.');
  yield {
    ...initial,
    stage: 'parse',
    instructions: preview.value.instructions,
  };
  const json = pickupJson;
  const parsed = await s.parseAsync(pickup, json);
  if (!parsed.success) throw new Error('Expected a valid window.');
  const utc = parsed.value.start.toISOString();
  const valid = {
    ...initial,
    instructions: parsed.value.instructions,
    start: json.start,
    utc,
  };
  yield { ...valid, stage: 'transform' };
  const early = await s.parseAsync(pickup, { ...json, end: json.start });
  if (early.success || early.issues[0]?.path[0] !== 'end')
    throw new Error('Expected an end time issue.');
  yield { ...valid, stage: 'validate', issue: early.issues[0].message };
}

/** Tie each step to the SDK output retained by the selected frame. */
export function customSchemaSteps({ frames, add, framework }: TurnEvidence) {
  for (const item of frames) {
    const { kind, release: result } = item.frame;
    if (result?.kind !== 'custom-schema') continue;
    if (kind === 'complete')
      add(
        item,
        'render',
        'Renderer',
        'Shows both windows',
        framework +
          ' keeps the valid pickup visible beside the rejected retry.',
        undefined,
        { label: 'Pickup checks', data: result },
      );
    if (kind !== 'parsed') continue;
    const details = {
      schema: [
        'Checks two dates',
        'Skillet converts each timestamp to a Date before comparing the two fields.',
      ],
      parse: [
        'Previews the instructions',
        'The instructions can appear before either time arrives.',
      ],
      transform: [
        'Accepts 9 to 11 a.m.',
        'The JSON keeps the original offset. The validated Date represents the same instant in UTC.',
      ],
      validate: [
        'Rejects 9 to 9 a.m.',
        'Both dates are valid. The custom check reports the zero-length window on the end field.',
      ],
    };
    const [title, description] = details[result.stage];
    add(item, result.stage, 'Hashbrown', title, description, undefined, {
      label: 'Pickup window',
      data: result,
    });
  }
}
