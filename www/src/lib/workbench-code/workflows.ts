import { example, type Examples, template } from './example';

/** Ownership, persistence and interrupted-workflow examples. */
export function workflowExamples(react: boolean, lesson: string): Examples {
  const chat = react ? 'chat' : 'this.chat';
  const state = react ? 'chat.state' : 'this.chat.state()';
  const approve = example(
    `const batch = ${chat}.pendingInterrupts${react ? '' : '()'};`,
  );
  const render = template(
    react,
    `<p>{message.content}</p>`,
    `<p>{{ message.content }}</p>`,
  );
  switch (lesson) {
    case 'message-history':
    case 'save-text-conversations': {
      const memory = lesson === 'message-history';
      return {
        render,
        choose: example(`const saved = localStorage.getItem(slot);`),
        save: example(
          memory
            ? `const retained = structuredClone(messages);`
            : `const history = { version: 1, messages };
const encoded = JSON.stringify(history);
localStorage.setItem(slot, encoded);`,
          memory ? 'retained' : 'setItem',
        ),
        state: example(`${chat}.setMessages([]);`),
        restore: example(
          memory
            ? `${chat}.setMessages(retained);`
            : `const history = decodeHistory(
  localStorage.getItem(slot),
);
if (history) {
  ${chat}.setMessages(history.messages);
}`,
          'setMessages',
        ),
      };
    }
    case 'public-endpoint':
    case 'server-threads': {
      const policy = `if (!session(req)) {
  return res.sendStatus(401);
}
if (isWrite(req) && req.get('origin') !== origin) {
  return res.sendStatus(403);
}
next();`;
      const save = `await fetch(threadUrl, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    expectedVersion: version,
    messages,
  }),
});`;
      return {
        render,
        policy: example(policy, 'session', '401'),
        allow: example(policy, 'next()'),
        owner: example(
          `const thread = await threads.read(
  res.locals.ownerId,
  req.params.id,
);
if (!thread) return res.sendStatus(404);`,
          'ownerId',
          '404',
        ),
        restore: example(`${chat}.setMessages(thread.messages);`),
        save: example(save, 'expectedVersion'),
        compete: example(save, 'PUT'),
        conflict: example(
          `const saved = await threads.compareAndSwap(
  ownerId, threadId, expectedVersion, history,
);
if (!saved) return res.sendStatus(409);`,
          '409',
        ),
      };
    }
    case 'shared-state':
      return {
        render,
        edit: example(`${chat}.setState({
  ...(${state} ?? initialState),
  planTitle: title,
});`),
        draft: example(
          `yield {
  type: EventType.STATE_SNAPSHOT,
  snapshot: { ...input.state, status: 'draft' },
};`,
          'snapshot:',
        ),
        ready: example(
          `yield {
  type: EventType.STATE_DELTA,
  delta: [{
    op: 'replace',
    path: '/status',
    value: 'ready',
  }],
};`,
          'path:',
          'value:',
        ),
      };
    case 'activities':
      return {
        render,
        progress: example(
          `yield {
  type: EventType.ACTIVITY_SNAPSHOT,
  messageId: activityId,
  activityType: 'plan-progress',
  content: { stage: 'context-checked' },
  replace: true,
};`,
          'content:',
        ),
        ready: example(
          `yield {
  type: EventType.ACTIVITY_DELTA,
  messageId: activityId,
  activityType: 'plan-progress',
  patch: [{
    op: 'replace',
    path: '/stage',
    value: 'reply-complete',
  }],
};`,
          'path:',
          'value:',
        ),
      };
    case 'interrupts':
      return {
        approve,
        render,
        edit: example(
          `const updated = {
  ...answers,
  [interrupt.id]: answer,
};`,
          'interrupt.id',
        ),
        resume: example(
          `${chat}.resume({
  batchId: batch.id,
  entries: batch.interrupts.map(({ id }) => ({
    interruptId: id,
    status: 'resolved' as const,
    payload: { approved: answers[id] === 'approve' },
  })),
});`,
          'interruptId',
          'payload:',
        ),
      };
    case 'production-recovery':
      return {
        approve,
        restore: example(
          `if (snapshot.threadId !== threadId) return;
${chat}.restoreConversation(snapshot, {
  expectedRevision,
});`,
          'restoreConversation',
        ),
        resume: example(
          `${chat}.resume({
  batchId: batch.id,
  entries: batch.interrupts.map(entry => ({
    interruptId: entry.id,
    metadata: entry.metadata,
    status: 'resolved' as const,
    payload: 'once',
  })),
});`,
          'payload:',
        ),
        handler: example(
          `const tool = {
  description: 'Accept the reviewed plan.',
  schema: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  returnDirect: true,
  default: acceptPlan,
};`,
          'default:',
        ),
        render: example(`const current = ${state};`),
        accept: example(
          `const recovery = readRecovery(await response.json());
const receipt = recovery.application;`,
          'application',
        ),
      };
    default:
      return {};
  }
}
