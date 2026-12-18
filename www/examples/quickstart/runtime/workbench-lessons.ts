/** The checked, server-owned workbench lessons. */
export type WorkbenchLessonId =
  | 'custom-schema'
  | 'schema-interop'
  | 'conversation-recovery'
  | 'expose-markdown'
  | 'sources-attribution'
  | 'provider-code-execution'
  | 'subagents'
  | 'http-retries'
  | 'production-recovery'
  | 'local-models'
  | 'javascript-runtime'
  | 'ui-kits'
  | 'ui-chatbot'
  | 'agent-decisions'
  | 'json-parser'
  | 'natural-forms'
  | 'server-threads'
  | 'public-endpoint'
  | 'first-plan'
  | 'conversation'
  | 'system-instructions'
  | 'prose'
  | 'predictions'
  | 'ui-selection'
  | 'generative-ui'
  | 'tool-grouping'
  | 'tools'
  | 'structured-output'
  | 'streaming'
  | 'schemas'
  | 'decisions'
  | 'debugging'
  | 'request-transformation'
  | 'shared-state'
  | 'activities'
  | 'interrupts'
  | 'message-history'
  | 'save-text-conversations';
/** Metadata shared by framework clients and their workbench shell. */
export interface WorkbenchLesson {
  /**
   * Where the lesson's API runs, when not on the public anonymous backend:
   * `production-reference` needs the opt-in Postgres host; `loopback` pages are
   * served everywhere, but their API answers only on a loopback host.
   */
  readonly host?: 'production-reference' | 'loopback';
  /**
   * `after-reload` when the lesson's recording reloads the page mid-run: the
   * published video shows the whole run, but the capture (and so the replay)
   * holds only the events after that reload. Recorders call
   * {@link assertWorkbenchCaptureAfterReload} before reloading.
   */
  readonly capture?: 'after-reload';
  readonly id: WorkbenchLessonId;
  readonly title: string;
  readonly format:
    | 'ui'
    | 'structured'
    | 'decision'
    | 'text'
    | 'predictions'
    | 'selection'
    | 'workflow'
    | 'history';
  readonly protocol: 'chat' | 'decision' | 'runtime' | 'local' | 'scripted';
  readonly inspector:
    | 'Model'
    | 'Agent'
    | 'Parser'
    | 'Form'
    | 'Markdown'
    | 'JSON'
    | 'Requests'
    | 'UI'
    | 'State'
    | 'Activities'
    | 'Interrupts'
    | 'Schema'
    | 'Transform'
    | 'Instructions'
    | 'History'
    | 'Saved text'
    | 'Server'
    | 'Access'
    | 'Runtime';
  readonly endpoint: string;
}
/** The sidebar sections; conversations are listed above the lesson groups. */
export type WorkbenchSidebarSection =
  'conversations' | 'start' | 'concepts' | 'production' | 'recipes';
/** The lesson groups shown in the sidebar, in display order. */
export const workbenchLessonGroups: readonly {
  readonly id: Exclude<WorkbenchSidebarSection, 'conversations'>;
  readonly title: string;
  readonly lessons: readonly WorkbenchLessonId[];
}[] = [
  {
    id: 'start',
    title: 'Get started',
    lessons: ['first-plan', 'conversation', 'system-instructions'],
  },
  {
    id: 'concepts',
    title: 'Concepts',
    lessons: [
      'generative-ui',
      'tools',
      'tool-grouping',
      'sources-attribution',
      'javascript-runtime',
      'provider-code-execution',
      'structured-output',
      'streaming',
      'schemas',
      'custom-schema',
      'schema-interop',
      'decisions',
      'shared-state',
      'activities',
      'subagents',
      'interrupts',
      'message-history',
    ],
  },
  {
    id: 'production',
    title: 'Production',
    lessons: [
      'production-recovery',
      'local-models',
      'debugging',
      'http-retries',
      'conversation-recovery',
      'request-transformation',
      'save-text-conversations',
      'server-threads',
      'public-endpoint',
    ],
  },
  {
    id: 'recipes',
    title: 'Recipes',
    lessons: [
      'prose',
      'expose-markdown',
      'predictions',
      'ui-selection',
      'ui-kits',
      'ui-chatbot',
      'agent-decisions',
      'json-parser',
      'natural-forms',
    ],
  },
];
/** The allowlisted lesson catalog; browser input cannot select arbitrary endpoints. */
export const workbenchLessons: readonly WorkbenchLesson[] = [
  {
    id: 'generative-ui',
    title: 'Generative UI',
    format: 'ui',
    inspector: 'UI',
    protocol: 'chat',
    endpoint: '/api/workbench/generative-ui',
  },
  {
    id: 'tools',
    title: 'Tools',
    format: 'ui',
    inspector: 'Requests',
    protocol: 'chat',
    endpoint: '/api/workbench/tools',
  },
  {
    id: 'tool-grouping',
    title: 'Tool grouping',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'sources-attribution',
    title: 'Sources and attributions',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'javascript-runtime',
    title: 'JavaScript runtime',
    format: 'text',
    protocol: 'runtime',
    inspector: 'Runtime',
    endpoint: '',
  },
  {
    id: 'provider-code-execution',
    title: 'Provider code execution',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },

  {
    id: 'local-models',
    title: 'Local models',
    format: 'structured',
    inspector: 'Model',
    protocol: 'local',
    endpoint: '',
  },
  {
    id: 'structured-output',
    title: 'Structured output',
    format: 'structured',
    inspector: 'JSON',
    protocol: 'chat',
    endpoint: '/api/workbench/structured-output',
  },
  {
    id: 'streaming',
    title: 'Streaming',
    format: 'structured',
    inspector: 'JSON',
    protocol: 'chat',
    endpoint: '/api/workbench/streaming',
  },
  {
    id: 'schemas',
    title: 'Schemas',
    format: 'structured',
    inspector: 'Schema',
    protocol: 'chat',
    endpoint: '/api/workbench/schemas',
  },
  {
    id: 'custom-schema',
    title: 'Custom schemas',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'schema-interop',
    title: 'Schema interop',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'decisions',
    title: 'Decisions',
    format: 'decision',
    inspector: 'JSON',
    protocol: 'decision',
    endpoint: '/api/workbench/decisions',
  },
  {
    id: 'subagents',
    title: 'Subagents',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'http-retries',
    title: 'HTTP retries',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'conversation-recovery',
    title: 'Conversation recovery',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'debugging',
    title: 'Debugging',
    format: 'ui',
    inspector: 'Requests',
    protocol: 'chat',
    endpoint: '/api/workbench/debugging',
  },
  {
    id: 'request-transformation',
    title: 'Request transformation',
    format: 'ui',
    inspector: 'Transform',
    protocol: 'chat',
    endpoint: '/api/workbench/request-transformation',
  },
  {
    id: 'prose',
    title: 'Prose',
    format: 'text',
    protocol: 'chat',
    inspector: 'Markdown',
    endpoint: '/api/workbench/prose',
  },
  {
    id: 'expose-markdown',
    title: 'Expose Markdown',
    format: 'text',
    protocol: 'scripted',
    inspector: 'Requests',
    endpoint: '',
  },
  {
    id: 'predictions',
    title: 'Predictive suggestions',
    format: 'predictions',
    protocol: 'chat',
    inspector: 'JSON',
    endpoint: '/api/workbench/predictions',
  },
  {
    id: 'ui-selection',
    title: 'UI selection',
    format: 'selection',
    protocol: 'decision',
    inspector: 'UI',
    endpoint: '/api/workbench/ui-selection',
  },
  {
    id: 'first-plan',
    title: 'First plan',
    format: 'ui',
    protocol: 'chat',
    inspector: 'UI',
    endpoint: '/api/workbench/first-plan',
  },
  {
    id: 'conversation',
    title: 'Messages and turns',
    format: 'text',
    protocol: 'chat',
    inspector: 'Requests',
    endpoint: '/api/workbench/conversation',
  },
  {
    id: 'system-instructions',
    title: 'System instructions',
    format: 'text',
    protocol: 'chat',
    inspector: 'Instructions',
    endpoint: '/api/workbench/system-instructions',
  },
  ...(['ui-kits', 'ui-chatbot'] as const).map((id) => ({
    id,
    title: id === 'ui-kits' ? 'UI Kits' : 'UI chatbot',
    format: 'ui' as const,
    inspector: 'UI' as const,
    protocol: 'chat' as const,
    endpoint: `/api/workbench/${id}`,
  })),
  ...(['shared-state', 'activities', 'interrupts'] as const).map((id) => ({
    id,
    title: {
      'shared-state': 'Shared agent state',
      activities: 'Activities',
      interrupts: 'Interrupt and resume',
    }[id],
    format: 'workflow' as const,
    inspector:
      id === 'activities'
        ? ('Activities' as const)
        : id === 'interrupts'
          ? ('Interrupts' as const)
          : ('State' as const),
    protocol: 'chat' as const,
    endpoint: `/api/workbench/${id}`,
  })),
  ...(['server-threads', 'public-endpoint'] as const).map((id) => ({
    id,
    title: id === 'server-threads' ? 'Server threads' : 'Public endpoints',
    format: 'history' as const,
    protocol: 'chat' as const,
    inspector:
      id === 'server-threads' ? ('Server' as const) : ('Access' as const),
    endpoint: `/api/workbench/server/${id}/chat`,
    host: 'loopback' as const,
    ...(id === 'server-threads' ? { capture: 'after-reload' as const } : {}),
  })),
  ...(['message-history', 'save-text-conversations'] as const).map((id) => ({
    id,
    title:
      id === 'message-history' ? 'Message history' : 'Save text conversations',
    format: 'history' as const,
    inspector:
      id === 'message-history' ? ('History' as const) : ('Saved text' as const),
    protocol: 'chat' as const,
    endpoint: `/api/workbench/${id}`,
    ...(id === 'save-text-conversations'
      ? { capture: 'after-reload' as const }
      : {}),
  })),
  ...(['agent-decisions', 'json-parser', 'natural-forms'] as const).map(
    (id) => ({
      id,
      title: {
        'agent-decisions': 'Decisions in agents',
        'json-parser': 'JSON parser',
        'natural-forms': 'Natural language forms',
      }[id],
      format: 'history' as const,
      protocol: 'chat' as const,
      inspector:
        id === 'agent-decisions'
          ? ('Agent' as const)
          : id === 'json-parser'
            ? ('Parser' as const)
            : ('Form' as const),
      endpoint: `/api/workbench/${id}`,
    }),
  ),
  {
    id: 'production-recovery',
    title: 'Production recovery',
    format: 'workflow',
    protocol: 'chat',
    inspector: 'State',
    endpoint: '/api/production/run',
    host: 'production-reference',
    capture: 'after-reload',
  },
];
/**
 * Lessons the hosted workbench serves, with their deterministic verification
 * host. Loopback lessons stay in: their pages and replays are hosted, only
 * their API is local.
 */
export const hostedWorkbenchLessons = workbenchLessons.filter(
  (lesson) => lesson.host !== 'production-reference',
);

/**
 * Whether a hostname is a loopback host, the only hosts the server lessons'
 * API answers on: `localhost`, `127.0.0.1` or `[::1]`.
 *
 * @param hostname - A URL hostname, such as `location.hostname`.
 */
export function isWorkbenchLoopbackHostname(hostname: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

/** Whether this host lacks the local server required by the lesson's Live controls. */
export function requiresLocalWorkbenchServer(
  lesson: Pick<WorkbenchLesson, 'host'>,
  hostname: string,
): boolean {
  return (
    (lesson.host === 'loopback' || lesson.host === 'production-reference') &&
    !isWorkbenchLoopbackHostname(hostname)
  );
}

/** The framework-specific instructions for starting the durable recovery server. */
export function productionReferenceSetupPath(sdk: 'react' | 'angular'): string {
  return `/docs/${sdk}/platform/b4run#run-the-reference`;
}

/** The lessons whose API answers only on a loopback host (`host: 'loopback'`). */
export type WorkbenchLoopbackLessonId = 'server-threads' | 'public-endpoint';

/**
 * Whether a lesson is a loopback lesson: its pages are served everywhere,
 * but its API answers only on a loopback host. Reads the lesson data's
 * `host`, so a new loopback lesson needs only that flag.
 *
 * @param id - A lesson id, or any string such as a report's lesson.
 */
export function isWorkbenchLoopbackLesson(
  id: string | null | undefined,
): id is WorkbenchLoopbackLessonId {
  return workbenchLessons.some(
    (lesson) => lesson.id === id && lesson.host === 'loopback',
  );
}

/** The loopback lessons' ids, in lesson order (see {@link isWorkbenchLoopbackLesson}). */
export const workbenchLoopbackLessonIds: readonly WorkbenchLoopbackLessonId[] =
  workbenchLessons.map((lesson) => lesson.id).filter(isWorkbenchLoopbackLesson);

/**
 * Throws unless a lesson is flagged `capture: 'after-reload'`. Recorders call
 * it right before reloading the page mid-run, so a new reload cannot ship a
 * replay that silently misses the run's start.
 *
 * @param id - The lesson being recorded.
 * @throws When the lesson is not flagged `capture: 'after-reload'`.
 */
export function assertWorkbenchCaptureAfterReload(id: string): void {
  const flagged = workbenchLessons.some(
    (lesson) => lesson.id === id && lesson.capture === 'after-reload',
  );
  if (!flagged)
    throw new Error(
      `Lesson ${id} reloads mid-recording; flag it capture: 'after-reload'`,
    );
}

/** Resolves a validated lesson query, defaulting safely to Generative UI. */
export function getWorkbenchLesson(search: string): WorkbenchLesson {
  const id = new URLSearchParams(search).get('lesson');
  return (
    workbenchLessons.find((lesson) => lesson.id === id) ?? workbenchLessons[0]
  );
}
