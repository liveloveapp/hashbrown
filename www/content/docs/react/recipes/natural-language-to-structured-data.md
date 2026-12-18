---
title: 'Natural language forms: Hashbrown React Docs'
meta:
  - name: description
    content: 'Generate a typed form draft, edit a separate reviewed copy, and explicitly apply validated values.'
---

# Natural language forms

Natural-language input can give a form a useful first draft. A customer describes a trip; the model proposes a destination and duration; the customer corrects those fields before submitting. This works well when prose is easier to start with than a blank form, but precise controls still matter.

Keep generated data, editable fields, and submitted application state separate. A response arriving in the browser must not submit the form or overwrite edits made while generation was in progress.

<hb-diagram diagram="recipe-form-state-boundaries"> </hb-diagram>

## Generate a form draft

Start with the [React Quickstart](/docs/react/start/quick). The following frontend example uses its configured Hashbrown provider and same-origin `/api/chat` endpoint. Keep the provider key and model configuration on the server. Mount the component beneath `HashbrownProvider` and keep it mounted for the conversation lifetime.

```tsx
import { useState } from 'react';
import { s } from '@hashbrownai/core';
import { useStructuredCompletion } from '@hashbrownai/react';
import { reviewTrip } from './review-trip';

export const tripSchema = s.object('A trip draft for user review', {
  destination: s.string('The destination city'),
  days: s.integer('Number of days'),
});

export function TripDraft() {
  const [input, setInput] = useState<{ id: string; text: string } | null>(null);
  const [reviewed, setReviewed] = useState<{
    sourceId: string;
    destination: string;
    days: number;
  } | null>(null);
  const [applied, setApplied] = useState<ReturnType<typeof reviewTrip>>(null);
  const result = useStructuredCompletion({
    input,
    schema: tripSchema,
    system: 'Extract a trip draft. Never submit or book anything.',
  });
  const canReview =
    !result.isLoading &&
    !result.error &&
    result.validation.status === 'valid' &&
    result.lastRunFinishReason === 'stop' &&
    input !== null;
  return (
    <section>
      <button
        disabled={result.isLoading}
        onClick={() => {
          setReviewed(null);
          setInput({ id: crypto.randomUUID(), text: 'Three days in Lisbon' });
        }}
      >
        Generate trip draft
      </button>
      {result.error ? (
        <p role="alert">Generation failed. Try again.</p>
      ) : (
        <pre>{JSON.stringify(result.preview, null, 2)}</pre>
      )}
      <button
        disabled={!canReview}
        onClick={() => {
          const draft = reviewTrip(result.result);
          if (canReview && draft && input)
            setReviewed({ ...draft, sourceId: input.id });
        }}
      >
        Review draft
      </button>
      {reviewed && (
        <fieldset disabled={result.isLoading}>
          <label>
            Destination{' '}
            <input
              value={reviewed.destination}
              onChange={(event) =>
                setReviewed({ ...reviewed, destination: event.target.value })
              }
            />
          </label>
          <label>
            Days{' '}
            <input
              type="number"
              value={reviewed.days}
              onChange={(event) =>
                setReviewed({ ...reviewed, days: Number(event.target.value) })
              }
            />
          </label>
          <button
            onClick={() => {
              const trip = reviewTrip(reviewed);
              if (canReview && trip && reviewed.sourceId === input?.id) {
                setApplied(trip);
                setReviewed(null);
              }
            }}
          >
            Apply
          </button>
        </fieldset>
      )}
      <p>
        Applied trip:{' '}
        {applied ? `${applied.destination}, ${applied.days} days` : 'None'}
      </p>
    </section>
  );
}
```

The completion starts with `null`, so mounting makes no request. The preview can change while generation runs. The structured completion API owns parsing here. A finish reason of `stop` tells you the model finished. Wait for validation to succeed before enabling **Review draft**. Check the trip limits before copying the result into editable fields. The workbench below demonstrates a separate text-and-parser implementation that also validates the original JSON document. For this form, require a trimmed destination of 1–120 characters and an integer duration from 1 through 14.

Create `review-trip.ts` with this application helper. It validates both a generated draft and the user’s edited values. It defines the boundary independently of the component library:

```ts
export function reviewTrip(
  value: unknown,
): { destination: string; days: number } | null {
  if (typeof value !== 'object' || value === null) return null;
  const trip = value as Record<string, unknown>;
  if (typeof trip.destination !== 'string' || typeof trip.days !== 'number')
    return null;
  const destination = trip.destination.trim();
  return destination.length > 0 &&
    destination.length <= 120 &&
    Number.isInteger(trip.days) &&
    trip.days >= 1 &&
    trip.days <= 14
    ? { destination, days: trip.days }
    : null;
}
```

The labelled inputs change only the reviewed copy. **Apply** validates it again and consumes that review. The source ID ties the fields to the current request; generating again discards the old review. This example has one local editor. Add an application revision check if another screen or client can change the accepted trip. A backend save must repeat value validation and check identity and ownership.

## Explore it in the workbench

The model proposes a [two-step plan](/docs/react/start/workbench). The user can edit the generated fields without changing the accepted plan. Only a validated submission advances the application revision.

<hb-workbench lesson="natural-forms">
</hb-workbench>

## Keep the values separate

| Value           | Who changes it                                 | Purpose                                             |
| --------------- | ---------------------------------------------- | --------------------------------------------------- |
| Request text    | The user                                       | Describes the desired plan.                         |
| Generated draft | The actual model response, parsed by Hashbrown | Proposes title and step values.                     |
| Reviewed fields | User editing a copy                    | Holds an editable application copy.                 |
| Applied plan    | Application submit handler                    | Holds the application's accepted plan and revision. |

The browser tool `readContext` returns the current plan and revision. If the user edits the first step and saves it, a follow-up asking for a shorter second step receives the edited version. The model can still change either field, so the revised draft needs a fresh review.

## Validate both the document and the edits

The parser's preview is useful while the response arrives. A fresh successful source, completed parser, and valid original JSON are required before Review can create an actionable form copy.

The application then validates the edited fields again when applying:

- A trimmed title of 1–120 characters.
- Exactly two steps, each 1–200 trimmed characters.
- The same user turn and assistant source that produced the reviewed draft.
- The same application revision on which that draft was based.
- A successful current run, with no error, pending interrupt, recovery requirement, or earlier Apply for this turn.

The handler rechecks these rules. A disabled button is presentation, not the validation boundary. Whitespace-only or oversized edits stay editable and cannot replace the accepted plan.

A new generation invalidates the previous review. A cancelled, failed, replaced, or stale response cannot reuse a completed-looking draft. The existing applied plan remains available throughout.

## Use current application context

The browser tool reads the accepted plan without changing it. The server pins the tool declaration and instructs the model to preserve the applied first step during the follow-up, including edits made after the earlier model response.

This is application-provided context. It is not authorization for a server write. If your form saves to a backend, validate the reviewed values again, verify identity and ownership, and show saving and failure states. See [Securing a Public Endpoint](/docs/react/recipes/public-endpoint).

Keep ordinary labelled inputs available. Users need a precise path to correct the generated draft; natural-language input does not replace usable controls or explicit submission.

## Implementation

- [React client](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/react/src/AuthoringWorkbench.tsx) binds the actual SDK and framework parser.
- [Shared authoring contract](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench-authoring.ts) defines the schema, original-document validation, and explicit review actions.
- [Capture and application guards](https://github.com/liveloveapp/hashbrown/blob/main/www/examples/quickstart/runtime/workbench.ts) bind observations and Apply to the current request and revision.

Use [Structured output](/docs/react/concept/structured-output) when you want the structured chat API to own parsing. Use [Streaming JSON Parser](/docs/react/recipes/json-parser) for the direct parser boundary shown here, or [Exposing components](/docs/react/concept/components) when the model should select trusted components.
