import type { ProviderCodeExecutionResult } from '../../runtime/workbench-evidence-result';

/** Present the provider code and output as inert text, with no download URL. */
export function ProviderCodeExecutionResultView({
  result,
}: {
  readonly result: ProviderCodeExecutionResult;
}) {
  const { code, output, file } = result;
  return (
    <section className="wb-evidence">
      <strong>Code Interpreter</strong>
      {code && (
        <pre>
          <code>{code}</code>
        </pre>
      )}
      {output && (
        <p className="wb-execution-output">
          Output <strong>{output}</strong>
        </p>
      )}
      {file && (
        <footer>
          <strong>{file.title}</strong>
          <dl>
            <div>
              <dt>Container ID</dt>
              <dd>{file.containerId}</dd>
            </div>
            <div>
              <dt>File ID</dt>
              <dd>{file.fileId}</dd>
            </div>
          </dl>
        </footer>
      )}
    </section>
  );
}
