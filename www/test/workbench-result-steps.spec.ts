import type { ResultLesson } from '../examples/quickstart/runtime/workbench-guided-lessons';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createWorkbenchStore } from '../examples/quickstart/runtime/workbench';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import {
  resultMessages,
  resultSteps,
} from '../examples/quickstart/runtime/workbench-result-steps';

function capture(lesson: ResultLesson, sdk: 'angular' | 'react') {
  const path = join(
    __dirname,
    '../public/video/docs/canonical-workbench-' +
      lesson +
      '-' +
      sdk +
      '-capture.json',
  );
  return (JSON.parse(readFileSync(path, 'utf8')) as WorkbenchCapture).events;
}

for (const sdk of ['react', 'angular'] as const) {
  const framework = sdk === 'react' ? 'React' : 'Angular';
  for (const turn of [1, 2]) {
    test(
      framework +
        ' Tools maps turn ' +
        turn +
        ' to tool, request, component and render evidence',
      () => {
        const events = capture('tools', sdk);

        const steps = resultSteps(events, turn, 'tools', framework);

        expect(
          steps.map(({ actor, index }) => [
            actor,
            events[index].turn,
            events[index].kind,
          ]),
        ).toEqual([
          ['Model', turn, 'event'],
          ['Browser', turn, 'tool'],
          ['Hashbrown', turn, 'request'],
          ['Model', turn, 'event'],
          ['Hashbrown', turn, 'parsed'],
          [framework, turn, 'complete'],
        ]);
        expect(events[steps[1].index].application.revision).toBe(turn - 1);
        expect(events[steps[3].index].json).toContain('"SummaryCard"');
        expect(events[steps[4].index].props).toEqual(
          events[steps[5].index].props,
        );
      },
    );

    test(
      framework +
        ' Prose distinguishes streamed chunks from parsed Markdown in turn ' +
        turn,
      () => {
        const events = capture('prose', sdk);
        const store = createWorkbenchStore('text');
        store.load(events);

        const steps = resultSteps(events, turn, 'prose', framework);
        if (turn === 2) {
          const stopped = steps.at(-1);
          store.seek(stopped?.index ?? -1);
          const reply = resultMessages(store.getSnapshot()).at(-1);
          const last = store.getSnapshot().frame;

          expect(steps.map((step) => step.focus)).toEqual([
            'markdown',
            'parse',
            'render',
            'cancel',
          ]);
          expect(last?.status).toBe('cancelled');
          expect(last?.json).toMatch(/checklist/i);
          expect(last?.json).toMatch(/^1\. .+[.!?]/m);
          expect(
            reply?.recipe?.kind === 'text'
              ? reply.recipe.markdown
              : reply?.content,
          ).toBe(last?.json);
          expect(last?.citation).toBeUndefined();
          return;
        }
        const [heading, parsed, body, marker, definition, citation] = steps.map(
          ({ index }) => events[index],
        );
        store.seek(steps[3].index);
        const reply = resultMessages(store.getSnapshot()).at(-1);

        expect(steps.map((step) => step.actor)).toEqual([
          'Model',
          'Hashbrown',
          framework,
          'Model',
          'Hashbrown',
          framework,
        ]);
        expect(heading.payload).toMatchObject({ type: 'TEXT_MESSAGE_CONTENT' });
        expect(parsed.recipe).toEqual({ kind: 'text', markdown: parsed.json });
        expect(parsed.json).toContain(heading.json);
        expect(body.json).not.toContain('[^');
        expect(definition.json).toMatch(/30 days/i);
        expect(definition.json).toMatch(/receipt/i);
        expect(citation.citation?.url).toBe('https://example.com/returns');
        expect(steps[2].title.includes('numbered list')).toBe(
          body.json.includes('1. '),
        );
        expect(marker.json).toContain('[^1]');
        expect(
          reply?.recipe?.kind === 'text'
            ? reply.recipe.markdown
            : reply?.content,
        ).toBe(marker.json);
        expect(definition.json).toContain('[^1]: ' + citation.citation?.url);
      },
    );
  }
}

test('a truncated Tools response cannot claim a tool continuation or a component', () => {
  const store = createWorkbenchStore();
  store.send('Create my plan');
  store.record('tool', {
    name: 'readContext',
    result: { revision: 0, plan: null },
  });
  store.record('request', {
    input: { messages: [{ role: 'user', content: 'Create my plan' }] },
  });
  store.record('event', { type: 'TEXT_MESSAGE_CONTENT', delta: '{"ui":[' });
  store.settle('error');

  const { events, turn } = store.getSnapshot();
  const steps = resultSteps(events, turn, 'tools', 'React');

  expect(steps.map((step) => step.focus)).toEqual(['handler', 'error']);
});

test('an incomplete parsed value does not imply the renderer received a proposal', () => {
  const store = createWorkbenchStore();
  store.send('Create my plan');
  store.parsed({ ui: [{ SummaryCard: { props: { title: 'Draft' } } }] });
  store.settle('complete', 'stop');

  const { events, turn } = store.getSnapshot();
  const steps = resultSteps(events, turn, 'tools', 'React');

  expect(steps.some((step) => step.focus === 'plan')).toBe(false);
});

test('no response text means no claim that Prose rendered an answer', () => {
  const store = createWorkbenchStore('text');
  store.send('Explain my plan');
  store.settle('complete', 'stop');

  const { events, turn } = store.getSnapshot();
  const steps = resultSteps(events, turn, 'prose', 'Angular');

  expect(steps.some((step) => step.focus === 'render')).toBe(false);
});

for (const lesson of ['tools', 'prose'] as const) {
  test(
    lesson +
      ' links a stopped request to cancellation, even without a first chunk',
    () => {
      const store = createWorkbenchStore(lesson === 'tools' ? 'ui' : 'text');
      store.send('First question');
      store.settle('cancelled');

      const { events, turn } = store.getSnapshot();
      const steps = resultSteps(events, turn, lesson, 'React');

      expect(steps.map((step) => step.focus)).toEqual(['cancel']);
    },
  );
}

for (const example of [
  'Example[^real].\n\n[^different]: https://example.org',
  'Example `[^one]`.\n\n[^one]: https://example.org',
]) {
  test(
    'Prose does not invent a resolved footnote for ' + example.split('\n')[0],
    () => {
      const store = createWorkbenchStore('text');
      const request = store.send('Explain footnotes');
      for (const chunk of [
        '# Title\n\n',
        '# Title\n\nExample',
        '# Title\n\n' + example,
      ]) {
        const previous = store.getSnapshot().frame?.json ?? '';
        store.record('event', {
          type: 'TEXT_MESSAGE_CONTENT',
          delta: chunk.slice(previous.length),
        });
        store.recordRecipe({ kind: 'text', markdown: chunk }, request.id);
      }
      store.settle('complete', 'stop');

      const { events, turn } = store.getSnapshot();
      const steps = resultSteps(events, turn, 'prose', 'React');

      expect(steps.some((step) => step.focus === 'definition')).toBe(false);
      if (example.includes('`'))
        expect(steps.some((step) => step.focus === 'marker')).toBe(false);
      expect(steps.at(-1)?.focus).toBe('render');
    },
  );
}
