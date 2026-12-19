import { CustomSchemaWorkbenchConversation } from './CustomSchemaWorkbench';
import { SchemaInteropWorkbenchConversation } from './SchemaInteropWorkbench';
import { ConversationRecoveryWorkbenchConversation } from './ConversationRecoveryWorkbench';
import { ExposeMarkdownWorkbenchConversation } from './ExposeMarkdownWorkbench';
import { SourcesAttributionWorkbenchConversation } from './SourcesAttributionWorkbench';
import { ProviderCodeExecutionWorkbenchConversation } from './ProviderCodeExecutionWorkbench';
import { ReleaseWorkbenchConversation } from './ReleaseWorkbench';
import { RecordedWorkbench } from './RecordedWorkbench';
import { isRecordedSession } from '../../runtime/workbench-guided-lessons';
import { ProductionWorkbenchConversation } from './ProductionWorkbench';
import { LocalModelsWorkbenchConversation } from './LocalModelsWorkbench';
import { RuntimeWorkbenchConversation } from './RuntimeWorkbench';
import { UiKitWorkbenchConversation } from './UiKitWorkbench';
import { AuthoringWorkbenchConversation } from './AuthoringWorkbench';
import { ServerWorkbenchConversation } from './ServerWorkbench';
import { HistoryWorkbenchConversation } from './HistoryWorkbench';
import { WorkflowWorkbenchConversation } from './WorkflowWorkbench';
import { resultPlan } from '../../runtime/workbench-result-steps';
import { PlanCard } from './WorkbenchPlanCard';
import { workbenchFirstPlanSystem } from '../../runtime/workbench-onboarding';
import { ProseWorkbenchConversation } from './ProseWorkbench';
import { PredictionsWorkbenchConversation } from './PredictionsWorkbench';
import { SelectionWorkbenchConversation } from './SelectionWorkbench';
import { DecisionWorkbenchConversation } from './DecisionWorkbench';
import { getWorkbenchLesson } from '../../runtime/workbench-lessons';
import { StructuredWorkbenchConversation } from './StructuredWorkbench';
import { s } from '@hashbrownai/core';
import { exposeComponent, useTool, useUiChat } from '@hashbrownai/react';
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import {
  createWorkbenchStore,
  isCurrentWorkbenchError,
  type WorkbenchStore,
  workbenchSystem,
} from '../../runtime/workbench';
import { createWorkbenchTransport } from '../../runtime/workbench-transport';
import {
  canAcceptSummary,
  messageOrigins,
  mountWorkbench,
  type ProposalOrigin,
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../runtime/workbench-view';

const firstPlanComponents = [
  exposeComponent(PlanCard, {
    name: 'SummaryCard',
    description: 'Show a concise two-step plan as a preview.',
    props: {
      title: s.string('A concise plan title'),
      steps: s.streaming.array(
        'The ordered plan steps',
        s.string('A concise action'),
      ),
    },
    children: false,
  }),
];

function RecordedPlan({ store }: { readonly store: WorkbenchStore }) {
  const plan = resultPlan(
    useSyncExternalStore(store.subscribe, store.getSnapshot),
  );
  return plan && <PlanCard {...plan} />;
}

/** Session shared by generated and application-rendered plan cards. */
export const Session = createContext<WorkbenchStore | null>(null);
/** Immutable assistant-message provenance for revision-checked acceptance. */
export const Origin = createContext<ProposalOrigin>({ turn: -1, revision: -1 });

/** Renders validated streaming props; acceptance is an explicit, revision-checked action. */
export function SummaryCard(props: {
  readonly title: string;
  readonly steps: string[];
  readonly format?: 'ui' | 'structured';
}) {
  const store = useContext(Session);
  if (!store) throw new Error('SummaryCard requires a workbench session.');
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const currentOrigin = useContext(Origin);
  const [origin] = useState(() => currentOrigin);
  const [used, setUsed] = useState(false);
  const allowed = canAcceptSummary(snapshot, origin, props, used);
  return (
    <PlanCard title={props.title} steps={props.steps}>
      <button
        type="button"
        className="wb-primary"
        data-plan-action={used ? 'saved' : 'proposed'}
        disabled={!allowed}
        onClick={() => {
          if (
            canAcceptSummary(store.getSnapshot(), origin, props, used) &&
            store.accept(props)
          )
            setUsed(true);
        }}
      >
        {used ? 'Plan accepted' : 'Accept plan'}
      </button>
      <p className="wb-muted">
        {used
          ? 'Saved to application state.'
          : allowed
            ? 'Ready for your review.'
            : 'Preview · unavailable for this run.'}
      </p>
    </PlanCard>
  );
}
const components = [
  exposeComponent(SummaryCard, {
    name: 'SummaryCard',
    description:
      'Propose a concise plan for the user to review and explicitly accept.',
    props: {
      title: s.string('A concise plan title'),
      steps: s.streaming.array(
        'The ordered plan steps',
        s.string('A clear, concise action'),
      ),
    },
    children: false,
  }),
];

/** Runs the canonical workbench with real Hashbrown streaming and read-only trace playback. */
function WorkbenchConversation({
  active,
  navigation,
}: {
  readonly active: boolean;
  readonly navigation: WorkbenchNavigation;
}) {
  const lesson = getWorkbenchLesson(window.location.search);
  const [store] = useState(() => createWorkbenchStore());
  const debugDenied = useRef(lesson.id === 'debugging');
  const [transport] = useState(() =>
    createWorkbenchTransport(store, undefined, lesson.endpoint, {
      getDebugDenied: () => debugDenied.current,
    }),
  );
  const [users, setUsers] = useState<Readonly<Record<string, ProposalOrigin>>>(
    {},
  );
  const host = useRef<HTMLDivElement>(null);
  const mounted = useRef<ReturnType<typeof mountWorkbench> | null>(null);
  const [live, setLive] = useState<HTMLElement | null>(null);
  const recorded = useRef('');
  const previousError = useRef<unknown>(undefined);
  const readContext = useTool({
    name: 'readContext',
    description:
      'Read the current accepted plan and application revision. This tool never changes state.',
    handler: async () => {
      const result = store.getSnapshot().application;
      store.record('tool', { name: 'readContext', result });
      return result;
    },
    deps: [store],
  });
  const chat = useUiChat({
    system:
      lesson.id === 'first-plan' ? workbenchFirstPlanSystem : workbenchSystem,
    components: lesson.id === 'first-plan' ? firstPlanComponents : components,
    tools: lesson.id === 'first-plan' ? [] : [readContext],
    transport,
  });
  const origins = messageOrigins(chat.messages, users);
  const commands = useRef({
    send: (content: string) => {
      void content; /* initialized below */
    },
    stop: () => {
      /* initialized below */
    },
    reset: () => {
      /* initialized below */
    },
  });
  useLayoutEffect(() => {
    commands.current = {
      send: (content) => {
        previousError.current = chat.error;
        const message = store.send(content);
        const snapshot = store.getSnapshot();
        setUsers((previous) => ({
          ...previous,
          [message.id]: {
            turn: snapshot.turn,
            revision: snapshot.application.revision,
          },
        }));
        recorded.current = '';
        chat.sendMessage(message);
      },
      stop: () => {
        stopWorkbench(store, chat);
      },
      reset: () => {
        stopWorkbench(store, chat);
        chat.setMessages([]);
        setUsers({});
        recorded.current = '';
      },
    };
  });
  useEffect(() => {
    if (!host.current) return;
    const shell = mountWorkbench(host.current, store, {
      framework: 'React',
      lesson,
      send: (content) => commands.current.send(content),
      stop: () => commands.current.stop(),
      reset: () => commands.current.reset(),
      setDebugDenied: (denied) => {
        debugDenied.current = denied;
      },
    });
    mounted.current = shell;
    setLive(shell.live);
    return () => {
      shell.dispose();
      mounted.current = null;
    };
  }, [store]);
  useLayoutEffect(() => {
    if (!active) {
      commands.current.stop();
      mounted.current?.pause();
    }
  }, [active]);
  useEffect(() => {
    mounted.current?.navigation(navigation);
  }, [navigation, live]);
  useEffect(() => {
    const message = chat.lastAssistantMessage;
    const snapshot = store.getSnapshot();
    if (snapshot.status !== 'loading') return;
    if (
      chat.error &&
      isCurrentWorkbenchError(
        snapshot,
        chat.messages,
        chat.error,
        previousError.current,
      )
    ) {
      store.settle('error');
      return;
    }
    if (!message || origins[message.id]?.turn !== snapshot.turn) return;
    const serialized = JSON.stringify(message.content);
    if (serialized && serialized !== recorded.current) {
      recorded.current = serialized;
      store.parsed(message.content);
    }
    if (!chat.isLoading && chat.lastRunFinishReason)
      store.settle(
        chat.lastRunFinishReason === 'stop' && !chat.pendingInterrupts
          ? 'complete'
          : 'error',
        chat.lastRunFinishReason,
      );
  }, [
    chat.lastAssistantMessage,
    chat.messages,
    chat.isLoading,
    chat.error,
    chat.lastRunFinishReason,
    origins,
    store,
  ]);
  useEffect(
    () => () => {
      commands.current.stop();
    },
    [],
  );
  return (
    <Session.Provider value={store}>
      <div ref={host} />
      {live &&
        createPortal(
          <Fragment>
            {lesson.id === 'tools' && <RecordedPlan store={store} />}
            {chat.messages.map((message, index) =>
              message.role === 'user' ? (
                <p key={message.id} className="wb-user">
                  {String(message.content)}
                </p>
              ) : message.role === 'assistant' ? (
                <Origin.Provider
                  key={message.id}
                  value={origins[message.id] ?? { turn: -1, revision: -1 }}
                >
                  {message.ui}
                </Origin.Provider>
              ) : message.role === 'error' ? (
                <p key={`error-${index}`} role="alert">
                  {lesson.id === 'debugging'
                    ? 'The request failed.'
                    : 'The request failed. Send a message to try again.'}
                </p>
              ) : null,
            )}
          </Fragment>,
          live,
        )}
    </Session.Provider>
  );
}

/** Retains independent SDK conversations and their captured application histories. */
export function Workbench() {
  const search = window.location.search;
  const lesson = getWorkbenchLesson(search);
  const LiveConversation = liveClient(lesson);
  const [conversations, setConversations] = useState([
    {
      id: '1',
      label:
        lesson.id === 'tool-grouping'
          ? 'Order lookup'
          : lesson.protocol === 'scripted'
            ? 'Returns'
            : 'Two-step plan',
    },
  ]);
  const [workspace] = useState(() => ({}));
  const [activeId, setActiveId] = useState('1');
  function create() {
    const id = String(conversations.length + 1);
    setConversations((previous) => [
      ...previous,
      { id, label: `Conversation ${id}` },
    ]);
    setActiveId(id);
  }
  return (
    <>
      {conversations.map((conversation) => {
        const Conversation =
          lesson.id !== 'tools' &&
          lesson.id !== 'prose' &&
          isRecordedSession(search, conversation.id)
            ? RecordedWorkbench
            : LiveConversation;
        return (
          <div key={conversation.id} hidden={conversation.id !== activeId}>
            <Conversation
              active={conversation.id === activeId}
              navigation={{
                currentId: conversation.id,
                workspace,
                activeId,
                conversations,
                select: setActiveId,
                create,
              }}
            />
          </div>
        );
      })}
    </>
  );
}

/** Select the stateful client once per render, including lesson-specific hosts. */
function liveClient({
  id,
  host,
  format,
}: ReturnType<typeof getWorkbenchLesson>) {
  if (host === 'loopback') return ServerWorkbenchConversation;
  switch (id) {
    case 'custom-schema':
      return CustomSchemaWorkbenchConversation;
    case 'schema-interop':
      return SchemaInteropWorkbenchConversation;
    case 'conversation-recovery':
      return ConversationRecoveryWorkbenchConversation;
    case 'expose-markdown':
      return ExposeMarkdownWorkbenchConversation;
    case 'sources-attribution':
      return SourcesAttributionWorkbenchConversation;
    case 'provider-code-execution':
      return ProviderCodeExecutionWorkbenchConversation;
    case 'subagents':
    case 'tool-grouping':
    case 'http-retries':
      return ReleaseWorkbenchConversation;
    case 'production-recovery':
      return ProductionWorkbenchConversation;
    case 'local-models':
      return LocalModelsWorkbenchConversation;
    case 'javascript-runtime':
      return RuntimeWorkbenchConversation;
    case 'ui-kits':
    case 'ui-chatbot':
      return UiKitWorkbenchConversation;
    case 'agent-decisions':
    case 'json-parser':
    case 'natural-forms':
      return AuthoringWorkbenchConversation;
  }
  return {
    ui: WorkbenchConversation,
    workflow: WorkflowWorkbenchConversation,
    history: HistoryWorkbenchConversation,
    text: ProseWorkbenchConversation,
    predictions: PredictionsWorkbenchConversation,
    selection: SelectionWorkbenchConversation,
    decision: DecisionWorkbenchConversation,
    structured: StructuredWorkbenchConversation,
  }[format];
}
