'use client';

import { HashbrownProvider, useChat } from '@hashbrownai/react';
import { useState } from 'react';
import launcherStyles from '../workbench/WorkbenchLauncher.module.css';
import styles from './ProseDemo.module.css';
import {
  createReleaseDemoTransport,
  type ReleaseDemoKind,
} from './release-demo-transport';

/** A repeatable, in-browser SDK demo used by the 0.9 release post. */
export function ReleaseDemo({ kind }: { kind: ReleaseDemoKind }) {
  const [responses, setResponses] = useState<readonly number[]>([]);
  const [transport] = useState(() =>
    createReleaseDemoTransport(kind, (status) =>
      setResponses((previous) => [...previous, status]),
    ),
  );

  return (
    <HashbrownProvider transport={transport} telemetry={false}>
      <DemoRun
        kind={kind}
        responses={responses}
        resetResponses={() => setResponses([])}
      />
    </HashbrownProvider>
  );
}

function DemoRun({
  kind,
  responses,
  resetResponses,
}: {
  kind: ReleaseDemoKind;
  responses: readonly number[];
  resetResponses: () => void;
}) {
  const chat = useChat({
    system: 'Demonstrate the returns policy.',
    debounceTime: 0,
  });
  const [start, setStart] = useState({ messages: 0, subagents: 0 });
  const subagents = chat.subagents.slice(start.subagents);
  const replies = chat.messages
    .slice(start.messages)
    .filter((message) => message.role === 'assistant');
  const isRetry = kind === 'http-retries';
  const label = isRetry
    ? 'Automatic HTTP retry demo'
    : 'Subagent lifecycle demo';

  return (
    <section className={styles.demo} aria-label={label}>
      <div>
        <button
          type="button"
          className={launcherStyles.button}
          disabled={chat.isLoading}
          onClick={() => {
            setStart({
              messages: chat.messages.length,
              subagents: chat.subagents.length,
            });
            resetResponses();
            chat.sendMessage({
              role: 'user',
              content: 'Explain the returns policy.',
            });
          }}
        >
          {isRetry ? 'Run retry demo' : 'Run subagent demo'}
        </button>
      </div>
      <div aria-live="polite">
        {isRetry && responses.length > 0 && (
          <ol>
            {responses.map((status, index) => (
              <li key={index}>
                HTTP {status}{' '}
                {status === 429 ? '· Too Many Requests' : '· Stream accepted'}
              </li>
            ))}
          </ol>
        )}
        {isRetry && chat.isLoading && responses.length === 1 && (
          <p>Waiting for the automatic retry…</p>
        )}
        {!isRetry && subagents.length > 0 && (
          <ul>
            {subagents.map((run) => (
              <li key={run.subagentRunId}>
                <strong>{run.name ?? run.subagentRunId}</strong> · {run.status}
                {replies
                  .filter(
                    (message) => message.subagentRunId === run.subagentRunId,
                  )
                  .map((message) => (
                    <p key={message.id}>
                      {typeof message.content === 'string'
                        ? message.content
                        : ''}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        )}
        {isRetry &&
          replies.map((message) => (
            <p key={message.id}>
              {typeof message.content === 'string' ? message.content : ''}
            </p>
          ))}
      </div>
      {chat.error && (
        <p role="alert">The demo couldn’t finish. Run it again to retry.</p>
      )}
    </section>
  );
}
