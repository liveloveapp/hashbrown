import type { File, Points, Section } from './workbench-source-excerpts';

/** Point the player to each SDK operation and the receipt check it protects. */
export function conversationRecoveryExcerpts(
  sdk: Section,
  react: boolean,
  file: File,
): Points {
  const session = file('runtime/workbench-conversation-recovery-session.ts');
  const restore = sdk(
    'Restore the retained call',
    'const expectedRevision =',
    'chat.restoreConversation(',
    'chat.restoreConversation(',
  );
  return {
    prompt: restore,
    restore,
    validate: session(
      'Match the original operation',
      'const [call] = pending.toolCalls',
      'const receipt =',
      'pending.serverRevision',
      'call.arguments.orderId',
    ),
    resume: sdk(
      'Submit one outcome',
      'pending: ',
      'resume: (options)',
      'resume: (options)',
    ),
    render: sdk(
      'Display the label status',
      '<dl>',
      '</dl>',
      react ? 'result.labelId ??' : 'data.labelId ??',
    ),
    cancel: sdk('Cancel the lookup', 'lesson.stop()', 'stopWorkbench('),
    error: session(
      'Handle a recovery error',
      'const fail =',
      "store.settle('error')",
    ),
  };
}
