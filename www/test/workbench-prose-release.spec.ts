import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import {
  workbenchMarkdownSource,
  workbenchRecipePrompts,
  workbenchTextSystem,
} from '../examples/quickstart/runtime/workbench-recipes';
import {
  resultMessages,
  resultSteps,
} from '../examples/quickstart/runtime/workbench-result-steps';
import { workbenchExcerpts } from '../src/lib/workbench-source-excerpts';
import { WORKBENCH_LESSON_FILES } from '../src/lib/workbench-source-files';

test('the Prose example supplies policy facts and its illustrative source without changing custom chat topics', () => {
  const [question, followup] = workbenchRecipePrompts.prose;

  expect(question).toContain('ORD-1041');
  expect(question).toContain(workbenchMarkdownSource);
  expect(workbenchMarkdownSource).toBe('https://example.com/returns');
  expect(followup).toContain('checklist');
  expect(workbenchTextSystem).toContain('30 days');
  expect(workbenchTextSystem).toContain('receipt');
  expect(workbenchTextSystem).toContain('user’s topic');
});

test('a marker split across chunks never exposes a dangling reference on the body step', () => {
  const store = createWorkbenchStore('text');
  const request = store.send('Cite the return policy');
  for (const delta of [
    '## Returns\n\n',
    'Within **30 days** with a receipt.',
    '[^',
    '1]',
    '\n\n[^1]: https://example.com/returns',
  ]) {
    store.record('event', { type: 'TEXT_MESSAGE_CONTENT', delta });
    store.recordRecipe(
      { kind: 'text', markdown: store.getSnapshot().frame?.json ?? '' },
      request.id,
    );
  }
  store.settle('complete', 'stop');
  const { events } = store.getSnapshot();

  const steps = resultSteps(events, 1, 'prose', 'React');
  const body = steps.find((step) => step.focus === 'render');

  expect(events[body?.index ?? 0].json).toBe(
    '## Returns\n\nWithin **30 days** with a receipt.',
  );
});

test('stopping between a transport chunk and the next SDK observation keeps the partial Markdown live and in replay', () => {
  const store = createWorkbenchStore('text');
  const request = store.send('Checklist');
  const header = '## Returns\n\n';
  const body = '1. Find your **receipt**.';
  store.record('event', { type: 'TEXT_MESSAGE_CONTENT', delta: header });
  store.recordRecipe({ kind: 'text', markdown: header }, request.id);
  store.record('event', { type: 'TEXT_MESSAGE_CONTENT', delta: body });
  store.settle('cancelled');
  const live = store.getSnapshot();
  const replay = createWorkbenchStore('text');
  replay.load(live.events);
  replay.seek(live.events.length - 1);

  const steps = resultSteps(live.events, 1, 'prose', 'Angular');

  expect(steps.map((step) => step.focus)).toEqual([
    'markdown',
    'parse',
    'render',
    'cancel',
  ]);
  for (const snapshot of [live, replay.getSnapshot()]) {
    const reply = resultMessages(snapshot).at(-1);
    expect(
      reply?.recipe?.kind === 'text' ? reply.recipe.markdown : reply?.content,
    ).toBe(header + body);
  }
});

for (const sdk of ['react', 'angular'] as const) {
  test(
    sdk +
      ' Prose stops with readable checklist text instead of a dangling marker',
    () => {
      const capture: WorkbenchCapture = JSON.parse(
        readFileSync(
          resolve(
            import.meta.dirname,
            '../public/video/docs/canonical-workbench-prose-' +
              sdk +
              '-capture.json',
          ),
          'utf8',
        ),
      );

      const stopped = capture.events.find((frame) => frame.kind === 'cancel');

      expect(stopped?.turn).toBe(2);
      expect(stopped?.json).toMatch(/\n2[.)]\s+\S+\s+\S+/);
      expect(stopped?.json.trim()).not.toMatch(/\n\d+[.)]?$/);
    },
  );

  test(
    sdk +
      ' Prose highlights the renderer and completion state instead of the recorder',
    () => {
      const source = (file: string) =>
        readFileSync(
          resolve(import.meta.dirname, '../examples/quickstart', file),
          'utf8',
        );

      const ranges = workbenchExcerpts(
        'prose',
        WORKBENCH_LESSON_FILES.prose[sdk],
        source,
      );
      const [file, points] = [...ranges][0];

      for (const key of [
        'parse',
        'definition',
        'citation',
        'cancel',
      ] as const) {
        const range = points[key]?.excerpt;
        const body = source(file)
          .split('\n')
          .slice((range?.start ?? 1) - 1, range?.end)
          .join('\n');
        expect(body, key).toContain(
          sdk === 'react' ? '<ProseRenderer' : '<hb-prose',
        );
        expect(body, key).not.toMatch(
          /store\.(recordRecipe|inspectCitation)\(/,
        );
      }
    },
  );

  test(
    sdk + ' examples map schema import and exposed Markdown to focused lessons',
    () => {
      const doc = (path: string) =>
        readFileSync(
          resolve(import.meta.dirname, '../content/docs', sdk, path + '.md'),
          'utf8',
        );

      const zod = doc('recipes/using-zod');
      const ark = doc('recipes/using-arktype');
      const migration = doc('migrations/prose');

      expect(zod).toContain('<hb-workbench lesson="schema-interop">');
      expect(ark).toContain('<hb-workbench lesson="schema-interop">');
      expect(migration).toContain('<hb-workbench lesson="expose-markdown">');
      expect(doc('recipes/prose')).toContain(workbenchMarkdownSource);
    },
  );
}

test('a later click on the first reply cannot replace the cancelled second reply', () => {
  const store = createWorkbenchStore('text');
  store.send('Policy');
  store.record('event', { type: 'TEXT_MESSAGE_CONTENT', delta: 'Policy[^1]' });
  store.settle('complete', 'stop');
  store.send('Checklist');
  store.record('event', {
    type: 'TEXT_MESSAGE_CONTENT',
    delta: '## Checklist\n\n1. Find the receipt.',
  });
  store.settle('cancelled');
  store.inspectCitation(
    { id: '1', number: 1, url: workbenchMarkdownSource },
    'assistant-1',
  );
  const { events } = store.getSnapshot();

  const steps = resultSteps(events, 2, 'prose', 'Angular');
  const terminal = events[steps.at(-1)?.index ?? -1];

  expect(events.at(-1)?.kind).toBe('choose');
  expect(terminal.kind).toBe('cancel');
  expect(terminal.citation).toBeUndefined();
});
