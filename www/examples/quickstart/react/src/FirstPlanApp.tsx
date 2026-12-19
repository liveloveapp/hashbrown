import { useState } from 'react';
import { s } from '@hashbrownai/core';
import { exposeComponent, useUiChat } from '@hashbrownai/react';
import { PlanCard } from './PlanCard';

/** The only UI the model may render: validated title and streaming steps. */
export const firstPlanComponents = [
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

/** Keeps the draft in React and the conversation in Hashbrown. */
export function FirstPlanApp() {
  const [draft, setDraft] = useState(
    'I’m giving a talk. Plan a live demo in two steps.',
  );
  const chat = useUiChat({
    system:
      'Help the user make and revise a two-step plan. For each message, render exactly one SummaryCard with a short title and two concise steps. Use the conversation to preserve any steps the user wants to keep.',
    components: firstPlanComponents,
  });

  function send() {
    const content = draft.trim();
    if (!content || chat.isLoading) return;
    chat.sendMessage({ role: 'user', content });
    setDraft('');
  }

  return (
    <main className="planner">
      <h1>Demo day</h1>
      {chat.messages.length === 0 && <p className="intro">What’s the plan?</p>}
      <ol aria-label="Conversation" aria-live="polite">
        {chat.messages.map((message, index) => {
          if (message.role === 'user' && typeof message.content === 'string') {
            return (
              <li className="question" key={index}>
                <strong>You</strong> {message.content}
              </li>
            );
          }
          if (message.role === 'assistant') {
            return (
              <li className="answer" key={index}>
                <strong>Hashbrown</strong>
                {message.ui}
              </li>
            );
          }
          return null;
        })}
      </ol>
      {chat.isLoading && <p role="status">Creating your plan…</p>}
      {chat.error && (
        <p role="alert">
          Check the server and model settings.{' '}
          <button
            type="button"
            disabled={chat.isLoading}
            onClick={() => chat.resendMessages()}
          >
            Retry
          </button>
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label htmlFor="prompt">Your message</label>
        <input
          id="prompt"
          placeholder="What would you change?"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={chat.isLoading || !draft.trim()}>
          Send message
        </button>
      </form>
    </main>
  );
}
