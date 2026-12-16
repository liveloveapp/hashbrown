import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { OrderRow } from '../../../runtime/workbench-release-result';

/** Expand a successful group without hiding the separate failure. */
@Component({
  selector: 'app-order-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wb-recorded-result' },
  template: `@for (row of rows(); track row.calls[0].toolCallId) {
    <article [attr.data-status]="row.error ? 'failure' : 'complete'">
      @if (row.calls.length > 1) {
        <details>
          <summary>{{ row.label }}</summary>
          @for (call of row.calls; track call.toolCallId) {
            <p>{{ call.label }}</p>
          }
        </details>
      } @else {
        <strong>{{ row.label }}</strong>
      }
      @if (row.error) {
        <p>{{ row.error }}</p>
      }
    </article>
  }`,
})
export class OrderRows {
  readonly rows = input.required<readonly OrderRow[]>();
}
