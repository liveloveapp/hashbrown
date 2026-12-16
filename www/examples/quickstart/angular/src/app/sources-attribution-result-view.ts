import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { SourcesAttributionResult } from '../../../runtime/workbench-evidence-result';

/** Keep the scripted plain-text provider fragments beside the answer that supplied them. */
@Component({
  selector: 'app-sources-attribution-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="wb-evidence">
    @let sources = result().sources;
    @let attributions = result().attributions;
    @for (answer of result().answers; track answer.id) {
      <article>
        <p>{{ answer.text }}</p>
        @for (entry of attributions; track $index) {
          @if (entry.assistantMessageId === answer.id) {
            <span class="wb-suggestion">{{ entry.attribution.html }}</span>
          }
        }
      </article>
    }
    @if (sources.length) {
      <footer>
        <strong
          >{{ sources.length }}
          {{ sources.length === 1 ? 'source' : 'sources' }}</strong
        >
        <span>
          · {{ attributions.length }}
          {{ attributions.length === 1 ? 'attribution' : 'attributions' }}</span
        >
        <ol>
          @for (source of sources; track source.id) {
            <li>{{ source.title }}</li>
          }
        </ol>
      </footer>
    }
  </section>`,
})
export class SourcesAttributionResultView {
  readonly result = input.required<SourcesAttributionResult>();
}
