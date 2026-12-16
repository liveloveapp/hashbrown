import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import type { WorkbenchNavigation } from '../../../runtime/workbench-view';
import {
  sourcesAttributionBatches,
  sourcesAttributionResult,
} from '../../../runtime/workbench-sources-attribution';
import { createEvidenceChat } from './evidence-chat';
import { SourcesAttributionResultView } from './sources-attribution-result-view';

/** Render the live resource projection or a historical frame in this Angular conversation. */
@Component({
  selector: 'app-sources-attribution-workbench-conversation',
  imports: [SourcesAttributionResultView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let frame = session.snapshot().frame;
      @let result = frame?.release;
      @if (result?.kind === 'sources-attribution') {
        <app-sources-attribution-result [result]="result" />
      }
      @if (frame?.status === 'error') {
        <p role="alert">The scripted request failed.</p>
      }
      @if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      }
    </div>`,
})
export class SourcesAttributionWorkbenchConversation implements AfterViewInit {
  readonly active = input.required<boolean>();
  readonly navigation = input.required<WorkbenchNavigation>();
  private readonly shell = viewChild.required<ElementRef<HTMLElement>>('shell');
  private readonly live = viewChild.required<ElementRef<HTMLElement>>('live');
  protected readonly session = createEvidenceChat(
    {
      kind: 'sources-attribution',
      batches: sourcesAttributionBatches,
      project: sourcesAttributionResult,
    },
    this.active,
    this.navigation,
  );

  ngAfterViewInit(): void {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
