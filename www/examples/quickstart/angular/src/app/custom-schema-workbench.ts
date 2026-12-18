import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import {
  customSchemaFrames,
  type CustomSchemaResult,
} from '../../../runtime/workbench-custom-schema';
import { createScriptedRun } from '../../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Keep the accepted pickup separate from the failed second check. */
@Component({
  selector: 'app-custom-schema-view',
  host: { class: 'wb-scripted-fields' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let window = result();
    <p>{{ window.instructions || 'Waiting for instructions…' }}</p>
    @if (window.utc) {
      <strong>9 to 11 a.m. · Valid</strong>
      <dl>
        <div>
          <dt>JSON start</dt>
          <dd>{{ window.start }}</dd>
        </div>
        <div>
          <dt>Date in UTC</dt>
          <dd>{{ window.utc }}</dd>
        </div>
      </dl>
    }
    @if (window.issue) {
      <article data-status="failure">
        <strong>9 to 9 a.m. · Invalid</strong>
        <p>{{ window.issue }}</p>
      </article>
    }
  `,
})
export class CustomSchemaView {
  readonly result = input.required<CustomSchemaResult>();
}

/** Bind a single local script to the shared Live workbench shell. */
@Component({
  selector: 'app-custom-schema-workbench-conversation',
  imports: [CustomSchemaView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let frame = session.snapshot().frame;
      @let result = frame?.release;
      @if (result?.kind === 'custom-schema') {
        <app-custom-schema-view [result]="result" />
      }
      @if (frame?.status === 'error') {
        <p role="alert">The scripted run failed.</p>
      }
      @if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      }
    </div>`,
})
export class CustomSchemaWorkbenchConversation implements AfterViewInit {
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
    'custom-schema',
    customSchemaFrames,
  );
  ngAfterViewInit(): void {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
