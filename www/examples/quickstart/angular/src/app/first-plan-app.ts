import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { s } from '@hashbrownai/core';
import {
  exposeComponent,
  RenderMessageComponent,
  uiChatResource,
} from '@hashbrownai/angular';
import { PlanCard } from './plan-card';

/** The only UI the model may render: validated title and streaming steps. */
export const firstPlanComponents = [
  exposeComponent(PlanCard, {
    name: 'SummaryCard',
    description: 'Show a concise two-step plan as a preview.',
    input: {
      title: s.string('A concise plan title'),
      steps: s.streaming.array(
        'The ordered plan steps',
        s.string('A concise action'),
      ),
    },
    children: false,
  }),
];

/** Keeps the draft in a signal and the conversation in Hashbrown. */
@Component({
  selector: 'app-root',
  imports: [RenderMessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main>
    <h1>Plan a project</h1>
    @if (chat.error()) {
      <p role="alert">
        Check the server and model settings.
        <button
          type="button"
          [disabled]="chat.isLoading()"
          (click)="chat.resendMessages()"
        >
          Retry
        </button>
      </p>
    } @else {
      <ol aria-label="Conversation">
        @for (message of chat.value(); track $index) {
          @if (message.role === 'user') {
            <li><strong>You</strong> {{ message.content }}</li>
          } @else if (message.role === 'assistant') {
            <li>
              <strong>Assistant</strong
              ><hb-render-message [message]="message" />
            </li>
          }
        }
      </ol>
    }
    @if (chat.isLoading()) {
      <p role="status">Creating your plan…</p>
    }
    <form (submit)="$event.preventDefault(); send()">
      <label for="prompt">Your message</label>
      <input
        id="prompt"
        #prompt
        [value]="draft()"
        (input)="draft.set(prompt.value)"
      />
      <button type="submit" [disabled]="chat.isLoading() || !draft().trim()">
        Send message
      </button>
    </form>
  </main>`,
})
export class FirstPlanApp {
  protected readonly draft = signal(
    'Create a two-step plan for a trusted UI demo.',
  );
  protected readonly chat = uiChatResource({
    system:
      'Help the user make and revise a two-step plan. For each message, render exactly one SummaryCard with a short title and two concise steps. Use the conversation to preserve any steps the user wants to keep.',
    components: firstPlanComponents,
  });

  protected send(): void {
    const content = this.draft().trim();
    if (!content || this.chat.isLoading()) return;
    this.chat.sendMessage({ role: 'user', content });
    this.draft.set('');
  }
}
