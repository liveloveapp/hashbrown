import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import {
  schemaInteropFrames,
  type SchemaInteropResult,
} from '../../../runtime/workbench-schema-interop';
import { createScriptedRun } from '../../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Render the decision only once the lookup actually returns. */
@Component({
  selector: 'app-schema-interop-view',
  host: { class: 'wb-scripted-fields' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let order = result();
    <dl>
      <div>
        <dt>Order ID</dt>
        <dd>{{ order.orderId || 'Required string' }}</dd>
      </div>
      @if (order.stage !== 'schema') {
        <div>
          <dt>Draft 7</dt>
          <dd>{{ order.stage === 'parse' ? 'Incomplete' : 'Valid' }}</dd>
        </div>
      }
      @if (order.decision) {
        <div>
          <dt>Account check</dt>
          <dd>Passed</dd>
        </div>
      }
    </dl>
    @if (order.decision) {
      <p>
        <strong>{{ order.decision }}</strong>
      </p>
    }
    @if (order.blocked) {
      <article data-status="failure">
        <strong>{{ order.blocked }} · Rejected</strong>
        <p>Order belongs to another account. Lookup skipped.</p>
      </article>
    }
  `,
})
export class SchemaInteropView {
  readonly result = input.required<SchemaInteropResult>();
}

/** Bind a single local script to the shared Live workbench shell. */
@Component({
  selector: 'app-schema-interop-workbench-conversation',
  imports: [SchemaInteropView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let frame = session.snapshot().frame;
      @let result = frame?.release;
      @if (result?.kind === 'schema-interop') {
        <app-schema-interop-view [result]="result" />
      }
      @if (frame?.status === 'error') {
        <p role="alert">The scripted run failed.</p>
      }
      @if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      }
    </div>`,
})
export class SchemaInteropWorkbenchConversation implements AfterViewInit {
  readonly active = input.required<boolean>();
  readonly navigation = input.required<WorkbenchNavigation>();
  private readonly shell = viewChild.required<ElementRef<HTMLElement>>('shell');
  private readonly live = viewChild.required<ElementRef<HTMLElement>>('live');
  protected readonly session = createRecipeWorkbenchSession(
    'scripted',
    this.active,
    this.navigation,
    {
      send: (): void => this.run.send(),
      stop: (): void => this.run.stop(),
      reset: (): void => this.run.reset(),
    },
  );
  private readonly run = createScriptedRun(
    this.session.store,
    'schema-interop',
    schemaInteropFrames,
  );
  ngAfterViewInit(): void {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
