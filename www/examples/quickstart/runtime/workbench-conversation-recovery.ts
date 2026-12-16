import type { TurnEvidence } from './workbench-result-steps';

/** The original call and its disposition, without the SDK's local recovery token. */
export interface ConversationRecoveryResult {
  readonly kind: 'conversation-recovery';
  readonly phase: 'pending' | 'checked' | 'resuming' | 'complete';
  readonly toolCallId: string;
  readonly serverRevision: number;
  readonly toolExecutions: number;
  readonly outcome: 'pending' | 'result' | 'unavailable';
  readonly labelId: string | null;
}

/** Restrict replay to the scripted order and consistent carrier observations. */
export function isConversationRecoveryResult(
  value: unknown,
): value is ConversationRecoveryResult {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ConversationRecoveryResult>;
  if (
    item.kind !== 'conversation-recovery' ||
    item.toolCallId !== 'label-1041' ||
    item.serverRevision !== 7 ||
    item.toolExecutions !== 0
  )
    return false;
  if (item.phase === 'pending')
    return item.outcome === 'pending' && item.labelId === null;
  return (
    (item.phase === 'checked' ||
      item.phase === 'resuming' ||
      item.phase === 'complete') &&
    ((item.outcome === 'result' && item.labelId === 'RL-1041') ||
      (item.outcome === 'unavailable' && item.labelId === null))
  );
}

/** Name each state consistently across the two SDKs and their read-only players. */
export function recoveryHeading(result: ConversationRecoveryResult): string {
  switch (result.phase) {
    case 'pending':
      return 'Confirmation missing';
    case 'checked':
      return result.labelId
        ? 'Carrier receipt found'
        : 'Carrier record unavailable';
    case 'resuming':
      return 'Resuming conversation';
    case 'complete':
      return result.labelId ? 'Return label recovered' : 'Label status unknown';
  }
}

/** Identify observed SDK transitions and the app's independent carrier lookup. */
export function conversationRecoverySteps({
  frames,
  complete,
  add,
  framework,
}: TurnEvidence) {
  for (const item of frames) {
    const { kind, payload } = item.frame;
    if (kind !== 'parsed' || !isConversationRecoveryResult(payload)) continue;
    const {
      phase,
      outcome,
      toolCallId,
      serverRevision,
      labelId,
      toolExecutions,
    } = payload;
    if (phase === 'pending')
      add(
        item,
        'restore',
        'Hashbrown',
        'Restores the pending call',
        'The browser closed before it received confirmation. Restoring the call leaves createReturnLabel idle.',
        undefined,
        {
          label: 'Pending browser call',
          data: { toolCallId, serverRevision, toolExecutions },
        },
      );
    if (phase === 'checked')
      add(
        item,
        'validate',
        'Browser',
        'Checks the carrier record',
        labelId
          ? 'The carrier receipt matches the original call ID and order number. It identifies a label that already exists.'
          : 'The carrier has no confirmation for this call. The label may already exist.',
        undefined,
        {
          label: 'Carrier lookup',
          data: { toolCallId, orderId: 1041, labelId },
        },
      );
    if (phase === 'resuming')
      add(
        item,
        'resume',
        'Hashbrown',
        'Resumes the conversation',
        labelId
          ? 'The continuation carries the known result for the original tool call at server revision 7.'
          : 'The continuation marks the result unavailable and leaves the external effect unknown.',
        undefined,
        {
          label: 'Recovery outcome',
          data: { serverRevision, toolCallId, status: outcome },
        },
      );
    if (phase === 'complete')
      add(
        complete,
        'render',
        'Renderer',
        labelId ? 'Shows the existing label' : 'Keeps the outcome unknown',
        framework +
          ' displays the settled outcome. The browser never ran the label tool again.',
        undefined,
        {
          label: 'Recovered conversation',
          data: { outcome, labelId, toolExecutions },
        },
      );
  }
}
