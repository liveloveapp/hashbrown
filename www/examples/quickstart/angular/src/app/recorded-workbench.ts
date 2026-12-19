import { subagentLabel } from '../../../runtime/workbench-release-result';
import { CustomSchemaView } from './custom-schema-workbench';
import { SchemaInteropView } from './schema-interop-workbench';
import { ConversationRecoveryView } from './conversation-recovery-workbench';
import { ExposeMarkdownView } from './expose-markdown-workbench';
import { SourcesAttributionResultView } from './sources-attribution-result-view';
import { ProviderCodeExecutionResultView } from './provider-code-execution-result-view';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { createWorkbenchStore } from '../../../runtime/workbench';
import { getWorkbenchLesson } from '../../../runtime/workbench-lessons';
import {
  recordedResult,
  type RecordedResult,
} from '../../../runtime/workbench-recorded';
import {
  mountWorkbench,
  type WorkbenchNavigation,
} from '../../../runtime/workbench-view';
import { OrderRows } from './order-rows';
import { PlanCard } from './workbench-plan-card';

/** Replay has no production client, model preparation, executor or persistence adapter. */
@Component({
  selector: 'app-recorded-workbench',
  imports: [
    PlanCard,
    OrderRows,
    CustomSchemaView,
    SchemaInteropView,
    ConversationRecoveryView,
    ExposeMarkdownView,
    SourcesAttributionResultView,
    ProviderCodeExecutionResultView,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #host></div>
    <div #output class="wb-recorded-result">
      @if (result(); as view) {
        @if (view.scenario?.kind === 'custom-schema') {
          <app-custom-schema-view [result]="view.scenario" />
        }
        @if (view.scenario?.kind === 'schema-interop') {
          <app-schema-interop-view [result]="view.scenario" />
        }
        @if (view.scenario?.kind === 'conversation-recovery') {
          <app-conversation-recovery-view [result]="view.scenario" />
        }
        @if (view.scenario?.kind === 'expose-markdown') {
          <app-expose-markdown-view [result]="view.scenario" />
        }
        @if (view.scenario?.kind === 'sources-attribution') {
          <app-sources-attribution-result [result]="view.scenario" />
        }
        @if (view.scenario?.kind === 'provider-code-execution') {
          <app-provider-code-execution-result [result]="view.scenario" />
        }
        @if (view.facts.length) {
          <dl>
            @for (fact of view.facts; track fact.label) {
              <div [attr.data-status]="fact.status">
                <dt>{{ fact.label }}</dt>
                <dd>{{ fact.value }}</dd>
              </div>
            }
          </dl>
        }
        @if (view.rows) {
          <app-order-rows [rows]="view.rows" />
        }
        @for (run of view.runs; track run.subagentRunId) {
          <article [attr.data-status]="run.status">
            <strong [title]="run.subagentRunId"
              >{{ subagentLabel(run) }} · {{ run.status }}</strong
            >
            @if (run.reply) {
              <p>{{ run.reply }}</p>
            }
          </article>
        }
        @if (view.plan; as plan) {
          <app-plan-card [title]="plan.title" [steps]="plan.steps" />
        }
        @if (view.text) {
          <p>{{ view.text }}</p>
        }
        @if (view.code) {
          <pre>{{ view.code }}</pre>
        }
        @for (suggestion of view.suggestions; track suggestion.title) {
          <article>
            <strong>{{ suggestion.title }}</strong>
            <p>{{ suggestion.reason }}</p>
          </article>
        }
      }
    </div>`,
})
export class RecordedWorkbench implements AfterViewInit {
  protected readonly subagentLabel = subagentLabel;
  readonly active = input.required<boolean>();
  readonly navigation = input.required<WorkbenchNavigation>();
  private readonly shell = signal<ReturnType<typeof mountWorkbench> | null>(
    null,
  );
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly output =
    viewChild.required<ElementRef<HTMLElement>>('output');
  private readonly destroyRef = inject(DestroyRef);
  protected readonly result = signal<RecordedResult | null>(null);
  constructor() {
    effect(() => {
      const shell = this.shell();
      shell?.navigation(this.navigation());
      if (!this.active()) shell?.pause();
    });
  }
  ngAfterViewInit() {
    const lesson = getWorkbenchLesson(window.location.search);
    const store = createWorkbenchStore(lesson.format);
    const view = mountWorkbench(this.host().nativeElement, store, {
      framework: 'Angular',
      managedChat: true,
      lesson,
      send: () => undefined,
      stop: () => undefined,
      reset: () => undefined,
    });
    view.live.append(this.output().nativeElement);
    const refresh = () =>
      this.result.set(recordedResult(lesson.id, store.getSnapshot().frame));
    const unsubscribe = store.subscribe(refresh);
    refresh();
    this.shell.set(view);
    this.destroyRef.onDestroy(() => {
      unsubscribe();
      view.dispose();
    });
  }
}
