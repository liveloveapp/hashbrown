import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { workbenchLessons } from '../examples/quickstart/runtime/workbench-lessons';
import {
  guidedLessons,
  isGuidedLesson,
} from '../examples/quickstart/runtime/workbench-guided-lessons';
import { parseWorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { workbenchMediaName } from '../src/components/workbench/workbench-media';

test('the guided player covers every checked lesson including the separate production host', () => {
  const registered = workbenchLessons.map((lesson) => lesson.id);

  expect([...guidedLessons].sort()).toEqual([...registered].sort());
  expect(isGuidedLesson('unknown')).toBe(false);
  expect(isGuidedLesson(undefined)).toBe(false);
});

for (const { id } of workbenchLessons) {
  for (const sdk of ['react', 'angular'] as const) {
    test(
      id +
        ' ' +
        sdk +
        ' has a safe, chronological step path through every recorded turn',
      async () => {
        const { resultSteps, resultTurns } =
          await import('../examples/quickstart/runtime/workbench-result-steps');
        const path = join(
          __dirname,
          '../public/video/docs/canonical-workbench-' +
            workbenchMediaName(id) +
            '-' +
            sdk +
            '-capture.json',
        );
        const capture = parseWorkbenchCapture(
          JSON.parse(readFileSync(path, 'utf8')),
        );
        if (!capture) throw new Error('Invalid capture');
        const { events } = capture;

        const turns = resultTurns(events);
        const steps = turns.flatMap((turn) =>
          resultSteps(
            events,
            turn,
            id,
            sdk === 'react' ? 'React' : 'Angular',
            turns,
          ),
        );

        expect(capture.lesson).toBe(id);
        expect(capture.framework).toBe(sdk);
        expect(turns).toEqual(
          id === 'production-recovery'
            ? [0]
            : [...new Set(events.map((e) => e.turn).filter(Boolean))],
        );
        expect(steps.length).toBeGreaterThan(turns.length);
        expect(
          steps.every(
            (s, i) =>
              s.index >= 0 &&
              s.index < events.length &&
              (!i || s.index > steps[i - 1].index),
          ),
        ).toBe(true);
        expect(
          steps.every(
            (s) =>
              s.actor &&
              s.explanation &&
              s.title &&
              s.title !== 'Recorded state',
          ),
        ).toBe(true);
        expect(JSON.stringify(steps.map((s) => s.detail))).not.toContain(
          '"grant":',
        );
      },
    );
  }
}
