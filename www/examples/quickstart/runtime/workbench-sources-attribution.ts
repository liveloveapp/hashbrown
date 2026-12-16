import { type AGUIEvent, EventType } from '@ag-ui/core';
import {
  type Chat,
  collectTurnAttributions,
  collectTurnSources,
  groupTurns,
} from '@hashbrownai/core';
import { annotatedAnswer } from './workbench-evidence-chat';
import type { SourcesAttributionResult } from './workbench-evidence-result';
import type { TurnEvidence } from './workbench-result-steps';

export {
  isSourcesAttributionResult,
  type SourcesAttributionResult,
} from './workbench-evidence-result';

/** Two scripted answers refer to the same policy. The provider fragments here contain plain text only. */
export function sourcesAttributionBatches(runId: string): AGUIEvent[][] {
  const policy = { id: 'returns', kind: 'document', title: 'Returns policy' };
  const carrier = {
    id: 'carrier',
    kind: 'document',
    title: 'Carrier requirements',
  };
  const returns = {
    provider: 'google',
    kind: 'search-suggestions',
    mustRender: true,
    html: 'Return window',
  };
  const shipping = { ...returns, html: 'Drop-off receipt' };
  return [
    annotatedAnswer(
      runId + '-policy',
      'Return order #1041 within 30 days with your receipt.',
      {
        sources: [policy],
        attribution: [returns],
      },
    ),
    annotatedAnswer(
      runId + '-shipping',
      'Keep the carrier’s drop-off receipt until the refund arrives.',
      {
        sources: [policy, carrier],
        attribution: [returns, shipping],
      },
    ),
  ];
}

/** Derive this turn's answer ownership and source list from the actual SDK projection. */
export function sourcesAttributionResult(
  messages: readonly Chat.AnyMessage[],
): SourcesAttributionResult | undefined {
  const turn = groupTurns(messages).at(-1);
  if (!turn) return;
  const answers = turn.assistants.flatMap(({ id, content }) =>
    typeof content === 'string' && content ? [{ id, text: content }] : [],
  );
  if (!answers.length) return;
  const sources = collectTurnSources(turn);
  const attributions = collectTurnAttributions(turn);
  return { kind: 'sources-attribution', answers, sources, attributions };
}

/** Identify each annotated answer, then show the two different collection policies. */
export function sourcesAttributionSteps({
  frames,
  add,
  framework,
}: TurnEvidence) {
  let first = false;
  let joined = false;
  for (const item of frames) {
    const { kind, payload, release } = item.frame;
    if (kind === 'request')
      add(
        item,
        'request',
        'Hashbrown',
        'Starts a return inquiry',
        'The browser sends one prompt to a scripted stream. Both assistant answers belong to this turn.',
      );
    if (
      first &&
      kind === 'event' &&
      payload &&
      typeof payload === 'object' &&
      'type' in payload &&
      payload.type === EventType.TEXT_MESSAGE_END
    )
      add(
        item,
        'response',
        'Server',
        'Repeats the policy source',
        'The carrier answer includes the same returns source ID and a second document.',
        undefined,
        { label: 'Answer annotations', data: payload },
      );
    if (release?.kind !== 'sources-attribution') continue;
    const { answers, sources, attributions } = release;
    if (
      kind === 'parsed' &&
      !first &&
      sources.length === 1 &&
      attributions.length === 1
    ) {
      first = true;
      add(
        item,
        'state',
        'Hashbrown',
        'Groups the first answer',
        'groupTurns starts a new turn at each user message. The first answer has its own ID and source.',
        undefined,
        { label: 'First answer', data: { answers, sources } },
      );
    }
    if (kind === 'parsed' && !joined && attributions.length === 3) {
      joined = true;
      add(
        item,
        'citation',
        'Hashbrown',
        'Collects two unique sources',
        'collectTurnSources keeps the first source for each ID. collectTurnAttributions keeps all three records with their answer IDs.',
        undefined,
        { label: 'Turn evidence', data: { sources, attributions } },
      );
    }
    if (kind === 'complete' && joined)
      add(
        item,
        'render',
        'Renderer',
        'Keeps attribution with each answer',
        framework +
          ' matches each attribution by assistantMessageId, including the repeated suggestion.',
        undefined,
        { label: 'Answer owners', data: attributions },
      );
  }
}
