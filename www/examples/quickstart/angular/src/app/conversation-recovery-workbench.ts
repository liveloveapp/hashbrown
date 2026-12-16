import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { chatResource } from '@hashbrownai/angular';
import {
  type ConversationRecoveryResult,
  isConversationRecoveryResult,
  recoveryHeading,
} from '../../../runtime/workbench-conversation-recovery';
import { createConversationRecoverySession } from '../../../runtime/workbench-conversation-recovery-session';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Render the receipt and browser activity from one immutable SDK observation. */
@Component({
  selector: 'app-conversation-recovery-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let data = result();
    <article
      [attr.data-recovery]="data.phase"
      [attr.data-status]="
        data.phase === 'complete' && data.labelId ? 'complete' : 'pending'
      "
    >
      <strong>{{ heading(data) }}</strong>
      <dl>
        <div>
          <dt>Return</dt>
          <dd>Order #1041</dd>
        </div>
        <div>
          <dt>Label</dt>
          <dd>
            {{
              data.labelId ??
                (data.outcome === 'pending' ? 'Pending' : 'Unknown')
            }}
          </dd>
        </div>
        <div>
          <dt>Browser tool calls</dt>
          <dd>{{ data.toolExecutions }}</dd>
        </div>
      </dl>
    </article>
  `,
})
export class ConversationRecoveryView {
  readonly result = input.required<ConversationRecoveryResult>();
  protected readonly heading = recoveryHeading;
}

/** Restore an inert browser call through chatResource and continue with explicit evidence. */
@Component({
  selector: 'app-conversation-recovery-workbench-conversation',
  imports: [ConversationRecoveryView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let snapshot = session.snapshot();
      @let frame = snapshot.frame;
      @let result = frame?.release;
      @if (frame?.status === 'error') {
        <p role="alert">Recovery failed. The label status is unknown.</p>
      } @else if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      } @else if (isRecovery(result)) {
        <app-conversation-recovery-view [result]="result" />
      }
      @if (snapshot.cursor === null && snapshot.status !== 'loading') {
        <label
          >Carrier lookup
          <select
            #choice
            [value]="unavailable() ? 'unavailable' : 'found'"
            (change)="unavailable.set(choice.value === 'unavailable')"
          >
            <option value="found">Label found</option>
            <option value="unavailable">Record unavailable</option>
          </select>
        </label>
      }
    </div>`,
})
export class ConversationRecoveryWorkbenchConversation implements AfterViewInit {
  readonly active = input.required<boolean>();
  readonly navigation = input.required<WorkbenchNavigation>();
  private readonly shell = viewChild.required<ElementRef<HTMLElement>>('shell');
  private readonly live = viewChild.required<ElementRef<HTMLElement>>('live');
  protected readonly unavailable = signal(false);
  protected readonly isRecovery = isConversationRecoveryResult;
  protected readonly session = createRecipeWorkbenchSession(
    'scripted',
    this.active,
    this.navigation,
    {
      send: () => {
        const expectedRevision = this.chat.recovery().revision;
        this.lesson.restore(this.unavailable(), (snapshot) => {
          this.chat.restoreConversation(snapshot, { expectedRevision });
        });
      },
      stop: () => this.stop(),
      reset: () => this.stop(),
    },
  );
  private readonly lesson = createConversationRecoverySession(
    this.session.store,
  );
  private readonly chat = chatResource({
    ...this.lesson.configuration,
    debounce: 0,
  });

  constructor() {
    effect(() => {
      this.lesson.observe({
        pending: this.chat.pendingConversationRecovery(),
        resume: (options) => this.chat.resumeConversationRecovery(options),
        busy: this.chat.isLoading() || this.chat.isResuming(),
        finishReason: this.chat.lastRunFinishReason(),
        error: this.chat.error(),
      });
    });
  }

  private stop() {
    this.lesson.stop();
    stopWorkbench(this.session.store, {
      isLoading: this.chat.isLoading(),
      isResuming: this.chat.isResuming(),
      stop: () => this.chat.stop(),
    });
  }

  ngAfterViewInit() {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
