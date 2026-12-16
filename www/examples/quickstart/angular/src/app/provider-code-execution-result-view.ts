import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ProviderCodeExecutionResult } from '../../../runtime/workbench-evidence-result';

/** Present the provider code and output as inert text, with no download URL. */
@Component({
  selector: 'app-provider-code-execution-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="wb-evidence">
    <strong>Code Interpreter</strong>
    @if (result().code; as code) {
      <pre><code>{{code}}</code></pre>
    }
    @if (result().output; as output) {
      <p class="wb-execution-output">
        Output <strong>{{ output }}</strong>
      </p>
    }
    @if (result().file; as file) {
      <footer>
        <strong>{{ file.title }}</strong>
        <dl>
          <div>
            <dt>Container ID</dt>
            <dd>{{ file.containerId }}</dd>
          </div>
          <div>
            <dt>File ID</dt>
            <dd>{{ file.fileId }}</dd>
          </div>
        </dl>
      </footer>
    }
  </section>`,
})
export class ProviderCodeExecutionResultView {
  readonly result = input.required<ProviderCodeExecutionResult>();
}
