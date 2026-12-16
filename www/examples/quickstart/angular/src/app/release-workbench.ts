import { subagentLabel } from '../../../runtime/workbench-release-result';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import { OrderRows } from './order-rows';
import { chatResource } from '@hashbrownai/angular';
import {
  createReleaseWorkbenchTransport,
  observeRelease,
  releaseDisplayResult,
} from '../../../runtime/workbench-release';
import { workbenchScriptedPrompt } from '../../../runtime/workbench-lesson-prompts';
import { getWorkbenchLesson } from '../../../runtime/workbench-lessons';
import {
  stopWorkbench,
  type WorkbenchNavigation,
} from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Uses Angular chatResource to observe scripted AG-UI events and real HTTP retry behavior. */
@Component({
  selector: 'app-release-workbench-conversation',
  imports: [OrderRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let frame = session.snapshot().frame;
      @let result = displayResult();
      @if (result?.kind === 'tool-grouping') {
        <app-order-rows [rows]="result.rows" />
      } @else if (result?.kind === 'subagents') {
        @for (run of result.runs; track run.subagentRunId) {
          <article [attr.data-status]="run.status">
            <strong [title]="run.subagentRunId"
              >{{ subagentLabel(run) }} · {{ run.status }}</strong
            >
            @if (run.reply) {
              <p>{{ run.reply }}</p>
            }
          </article>
        }
      } @else if (result?.kind === 'http-retries') {
        <dl>
          @for (status of result.statuses; track $index) {
            <div [attr.data-status]="status">
              <dt>Attempt {{ $index + 1 }}</dt>
              <dd>HTTP {{ status }}</dd>
            </div>
          }
        </dl>
        @if (result.reply) {
          <p>{{ result.reply }}</p>
        }
      }
      @if (frame?.status === 'error') {
        <p role="alert">
          {{
            result?.kind === 'http-retries' && result.retryAfter === 6
              ? 'Retry skipped. A 6 s wait exceeds the 5 s budget.'
              : 'The scripted request failed.'
          }}
        </p>
      }
      @if (
        transport.kind === 'http-retries' &&
        session.snapshot().cursor === null &&
        session.snapshot().status !== 'loading'
      ) {
        <label
          >Retry-After
          <select
            #wait
            [value]="retryAfter"
            (change)="retryAfter = wait.value === '6' ? 6 : 1"
          >
            <option value="1">1 s</option>
            <option value="6">6 s · over budget</option>
          </select></label
        >
      }
      @if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      }
    </div>`,
})
export class ReleaseWorkbenchConversation implements AfterViewInit {
  protected readonly subagentLabel = subagentLabel;
  readonly active = input.required<boolean>();
  readonly navigation = input.required<WorkbenchNavigation>();
  private readonly shell = viewChild.required<ElementRef<HTMLElement>>('shell');
  private readonly live = viewChild.required<ElementRef<HTMLElement>>('live');
  private previousError: unknown;
  protected readonly session = createRecipeWorkbenchSession(
    'scripted',
    this.active,
    this.navigation,
    {
      send: () => {
        this.previousError = this.chat.error();
        const prompt = workbenchScriptedPrompt(this.transport.kind);
        this.chat.sendMessage(this.session.store.send(prompt));
      },
      stop: () => this.stop(),
      reset: () => {
        this.stop();
        this.chat.setMessages([]);
      },
    },
  );
  protected readonly displayResult = computed(() =>
    releaseDisplayResult(this.session.snapshot().frame),
  );
  protected retryAfter: 1 | 6 = 1;
  protected readonly transport = createReleaseWorkbenchTransport(
    this.session.store,
    getWorkbenchLesson(window.location.search).id,
    () => this.retryAfter,
  );
  private readonly chat = chatResource({
    system:
      this.transport.kind === 'tool-grouping'
        ? 'Check the order history.'
        : 'Demonstrate the returns policy.',
    debounce: 0,
    transport: this.transport,
  });
  constructor() {
    effect(() => {
      if (this.chat.error()) {
        if (this.chat.error() !== this.previousError)
          this.session.store.settle('error');
        return;
      }
      observeRelease(
        this.session.store,
        this.transport,
        this.chat.value(),
        this.chat.subagents(),
        this.chat.isLoading(),
        this.chat.lastRunFinishReason(),
      );
    });
  }
  private stop(): void {
    stopWorkbench(this.session.store, {
      isLoading: this.chat.isLoading(),
      isResuming: this.chat.isResuming(),
      stop: () => this.chat.stop(),
    });
  }
  ngAfterViewInit(): void {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
