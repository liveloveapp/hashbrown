import type { OrderRow } from '../../runtime/workbench-release-result';

/** Expand a successful group without hiding the separate failure. */
export function OrderRows({ rows }: { readonly rows: readonly OrderRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <article
          key={row.calls[0].toolCallId}
          data-status={row.error ? 'failure' : 'complete'}
        >
          {row.calls.length > 1 ? (
            <details>
              <summary>{row.label}</summary>
              {row.calls.map((call) => (
                <p key={call.toolCallId}>{call.label}</p>
              ))}
            </details>
          ) : (
            <strong>{row.label}</strong>
          )}
          {row.error && <p>{row.error}</p>}
        </article>
      ))}
    </>
  );
}
