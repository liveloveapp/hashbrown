import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Renders streamed steps with local checkboxes. */
@Component({
  selector: 'app-plan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<article class="checklist" aria-label="Summary card">
    <h2>{{ title() || 'Building your plan…' }}</h2>
    <ol>
      @for (step of steps(); track $index) {
        <li>
          <label><input type="checkbox" />{{ step }}</label>
        </li>
      }
    </ol>
  </article>`,
})
export class PlanCard {
  readonly title = input.required<string>();
  readonly steps = input.required<string[]>();
}
