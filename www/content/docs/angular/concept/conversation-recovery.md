---
title: 'Conversation recovery: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Resolve pending browser operations after a disconnect without repeating a write.'
---

# Conversation recovery

The carrier may create a return label just before the browser disconnects. A missing response leaves the outcome unknown. Repeating the tool could create a second label.

## Match the pending operation

After `restoreConversation`, read `chat.pendingConversationRecovery()`. The server owns the saved revision. Match each pending call to the original operation using the call ID, tool name and arguments. Look up the receipt in an authoritative record for the signed-in customer.

```ts
import type {
  PendingConversationRecovery,
  ResumeConversationRecoveryOptions,
} from '@hashbrownai/core';

export function settleLabel(
  pending: PendingConversationRecovery,
  operation: { callId: string; orderId: number; serverRevision: number },
  receipt: { labelId: string } | undefined,
): ResumeConversationRecoveryOptions {
  const [call] = pending.toolCalls;
  if (
    pending.toolCalls.length !== 1 ||
    pending.interrupts.length ||
    pending.serverRevision !== operation.serverRevision ||
    call.id !== operation.callId ||
    call.name !== 'createReturnLabel' ||
    call.arguments.orderId !== operation.orderId
  ) {
    throw new Error('The pending batch does not match the label request.');
  }
  return {
    batchId: pending.id,
    outcomes: [
      receipt
        ? { toolCallId: call.id, status: 'result', value: receipt }
        : { toolCallId: call.id, status: 'unavailable' },
    ],
  };
}
```

This function accepts a single call without interrupts. Pass its result to `chat.resumeConversationRecovery`. An unavailable receipt leaves the effect unknown. If the continuation itself loses its acknowledgement, refresh from the server before acting again. See [recovered batches and protected interrupts](/docs/angular/concept/interrupt-and-resume#settle-recovered-browser-work) for the general case.

## Explore it in the workbench

The [Angular client](/docs/angular/start/workbench) restores a scripted server snapshot for order #1041. A matching receipt supplies label `RL-1041` without running the browser tool again. The server and carrier lookup are simulated locally.

<hb-workbench lesson="conversation-recovery">
</hb-workbench>
