import type { SourcesAttributionResult } from '../../runtime/workbench-evidence-result';

/** Keep the scripted plain-text provider fragments beside the answer that supplied them. */
export function SourcesAttributionResultView({
  result,
}: {
  readonly result: SourcesAttributionResult;
}) {
  const { answers, sources, attributions } = result;
  return (
    <section className="wb-evidence">
      {answers.map((answer) => (
        <article key={answer.id}>
          <p>{answer.text}</p>
          {attributions.map(
            ({ assistantMessageId, attribution }, index) =>
              assistantMessageId === answer.id && (
                <span className="wb-suggestion" key={index}>
                  {attribution.html}
                </span>
              ),
          )}
        </article>
      ))}
      {sources.length > 0 && (
        <footer>
          <strong>
            {sources.length} {sources.length === 1 ? 'source' : 'sources'}
          </strong>
          <span>
            {' '}
            · {attributions.length}{' '}
            {attributions.length === 1 ? 'attribution' : 'attributions'}
          </span>
          <ol>
            {sources.map((source) => (
              <li key={source.id}>{source.title}</li>
            ))}
          </ol>
        </footer>
      )}
    </section>
  );
}
