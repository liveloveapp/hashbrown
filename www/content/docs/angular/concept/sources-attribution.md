---
title: 'Sources and attributions: Hashbrown Angular Docs'
meta:
  - name: description
    content: 'Deduplicate sources without losing the provider attribution attached to each answer.'
---

# Sources and attributions

A turn can contain several assistant messages. Two messages can reference the same document and still carry separate display obligations.

## Keep ownership on the answer

`collectTurnSources` returns the first source for each ID in a turn. A citation’s `sourceId` identifies the document. `collectTurnAttributions` preserves every provider attribution, including repeats, along with its `assistantMessageId`.

```ts
import {
  type Chat,
  collectTurnAttributions,
  collectTurnSources,
  groupTurns,
} from '@hashbrownai/core';

export function annotate(messages: readonly Chat.AnyMessage[]) {
  return groupTurns(messages).map((turn) => {
    const entries = collectTurnAttributions(turn);
    return {
      sources: collectTurnSources(turn),
      answers: turn.assistants.map((answer) => ({
        answer,
        attributions: entries
          .filter((entry) => entry.assistantMessageId === answer.id)
          .map((entry) => entry.attribution),
      })),
    };
  });
}
```

Angular can render one source list for the turn. Keep required attributions beside their answers using the provider’s supported integration. The collectors preserve the original data. They do not sanitize HTML. See [tool citations](/docs/angular/concept/functions#citations) for the rendering contract.

## Explore it in the workbench

The [scripted conversation](/docs/angular/start/workbench) starts with a return policy and adds the carrier’s receipt requirements. Both answers reference the policy. It appears once in the source list, and the two answers retain all three attribution records.

<hb-workbench lesson="sources-attribution">
</hb-workbench>
