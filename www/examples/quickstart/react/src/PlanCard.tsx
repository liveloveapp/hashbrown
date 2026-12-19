/** Renders streamed steps with local checkboxes. */
export function PlanCard(props: {
  readonly title: string;
  readonly steps: string[];
}) {
  return (
    <article className="checklist" aria-label="Summary card">
      <h2>{props.title || 'Building your plan…'}</h2>
      <ol>
        {(props.steps ?? []).map((step, index) => (
          <li key={index}>
            <label>
              <input type="checkbox" />
              {step}
            </label>
          </li>
        ))}
      </ol>
    </article>
  );
}
