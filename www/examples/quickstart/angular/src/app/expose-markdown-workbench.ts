import { NgComponentOutlet } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { exposeMarkdown } from '@hashbrownai/angular';
import {
  exposeMarkdownFrames,
  type ExposeMarkdownResult,
} from '../../../runtime/workbench-expose-markdown';
import { createScriptedRun } from '../../../runtime/workbench-scripted-run';
import type { WorkbenchNavigation } from '../../../runtime/workbench-view';
import { createRecipeWorkbenchSession } from './recipe-workbench-session';

/** Keep policy and citation handling with the renderer, outside the streamed props. */
@Component({
  selector: 'app-expose-markdown-view',
  host: { class: 'wb-scripted-fields' },
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container
      [ngComponentOutlet]="markdown.component"
      [ngComponentOutletInjector]="rendererInjector"
      [ngComponentOutletInputs]="{ children: result().children }"
    />
    @if (source()) {
      <p role="status">Return policy · {{ source() }}</p>
    }
  `,
})
export class ExposeMarkdownView {
  readonly result = input.required<ExposeMarkdownResult>();
  protected readonly source = linkedSignal({
    source: this.result,
    computation: (): string | undefined => undefined,
  });
  protected readonly markdown = exposeMarkdown({
    className: 'wb-markdown',
    caret: true,
    segmenter: false,
    citations: true,
    onCitationClick: ({ mouseEvent, citation }) => {
      mouseEvent.preventDefault();
      this.source.set(citation.url);
    },
  });
  protected readonly rendererInjector = Injector.create({
    providers: this.markdown.providers ?? [],
    parent: inject(Injector),
  });
}

/** Bind a single local script to the shared Live workbench shell. */
@Component({
  selector: 'app-expose-markdown-workbench-conversation',
  imports: [ExposeMarkdownView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #shell></div>
    <div #live class="wb-recorded-result">
      @let frame = session.snapshot().frame;
      @let result = frame?.release;
      @if (result?.kind === 'expose-markdown') {
        <app-expose-markdown-view [result]="result" />
      }
      @if (frame?.status === 'error') {
        <p role="alert">The scripted run failed.</p>
      }
      @if (frame?.status === 'cancelled') {
        <p role="status">Run stopped.</p>
      }
    </div>`,
})
export class ExposeMarkdownWorkbenchConversation implements AfterViewInit {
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
    'expose-markdown',
    exposeMarkdownFrames,
  );
  ngAfterViewInit(): void {
    this.session.mount(this.shell().nativeElement, this.live().nativeElement);
  }
}
