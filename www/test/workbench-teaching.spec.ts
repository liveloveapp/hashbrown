import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { lessonPrompts } from '../examples/quickstart/runtime/workbench-lesson-prompts';
import type { WorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import {
  type WorkbenchLessonId,
  workbenchLessons,
} from '../examples/quickstart/runtime/workbench-lessons';
import {
  resultSteps,
  resultTurns,
} from '../examples/quickstart/runtime/workbench-result-steps';
import type { SourceFocus } from '../examples/quickstart/runtime/workbench-source-focus';
import { workbenchMediaId } from '../src/components/workbench/workbench-lessons';
import { teachingExamples } from '../src/lib/workbench-code';

// Pin the operation a reader should see, independently of source line numbers.
const evidence = {
  'first-plan': ['Renderer', 'render', /message\.ui|hb-render-message/],
  'generative-ui': ['Model', 'component', /SummaryCard/],
  tools: ['Browser', 'handler', /readPlan\(|this\.plan\(/],
  'structured-output': ['Model', 'response', /message\.preview/],
  streaming: ['Hashbrown', 'firstStep', /steps.*\[0\]/],
  schemas: ['Hashbrown', 'schema', /streaming\.array/],
  'system-instructions': [
    'Server',
    'policy',
    /role: 'system'[\s\S]*trusted UI/,
  ],
  conversation: ['Hashbrown', 'request', /sendMessage/],
  debugging: ['Server', 'response', /response\.status/],
  'request-transformation': ['Server', 'transform', /context\.policy/],
  'ui-kits': ['Model', 'selectStepsCard', /StepsCard/],
  'ui-chatbot': ['Renderer', 'reading', /steps/],
  prose: ['Hashbrown', 'cancel', /\.stop\(/],
  decisions: ['Model', 'decision', /nextAction[\s\S]*confidence/],
  'ui-selection': ['Model', 'decision', /pick.*confidence/],
  predictions: ['Model', 'suggest', /suggestions/],
  'message-history': ['Hashbrown', 'restore', /setMessages\(retained/],
  'save-text-conversations': ['Browser', 'save', /localStorage\.setItem/],
  'agent-decisions': ['Server', 'handler', /0\.75[\s\S]*clarify/],
  'json-parser': ['Browser', 'validate', /JSON\.parse/],
  'natural-forms': ['Hashbrown', 'continuation', /tools:.*readContext/],
  'shared-state': ['Browser', 'edit', /setState/],
  activities: ['Server', 'ready', /reply-complete/],
  interrupts: ['Hashbrown', 'resume', /interruptId/],
  'javascript-runtime': ['QuickJS', 'execute', /runtime\.run/],
  'local-models': ['Hashbrown', 'request', /experimental_chrome/],
  'public-endpoint': ['Server', 'owner', /ownerId[\s\S]*404/],
  'server-threads': ['Server', 'conflict', /409/],
  'production-recovery': ['Server', 'accept', /recovery\.application/],
  'tool-grouping': ['Server', 'call', /TOOL_CALL_RESULT/],
  'sources-attribution': [
    'Hashbrown',
    'citation',
    /collectTurnSources[\s\S]*collectTurnAttributions/,
  ],
  subagents: ['Renderer', 'render', /subagentRunId/],
  'http-retries': ['Hashbrown', 'policy', /shouldRetry/],
  'custom-schema': ['Hashbrown', 'validate', /end <= start/],
  'schema-interop': ['Hashbrown', 'policy', /narrow/],
  'conversation-recovery': ['Hashbrown', 'resume', /outcomes/],
  'expose-markdown': ['Browser', 'component', /exposeMarkdown/],
  'provider-code-execution': ['Hashbrown', 'call', /code_execution/],
} satisfies Record<WorkbenchLessonId, [string, SourceFocus, RegExp]>;

for (const { id, protocol } of workbenchLessons) {
  for (const sdk of ['react', 'angular'] as const) {
    test(
      sdk +
        ' ' +
        id +
        ' highlights the operation for the actor that performs it',
      () => {
        const path = join(
          import.meta.dirname,
          '../public/video/docs',
          workbenchMediaId(id, sdk) + '-capture.json',
        );
        const { events } = JSON.parse(
          readFileSync(path, 'utf8'),
        ) as WorkbenchCapture;
        const framework = sdk === 'react' ? 'React' : 'Angular';
        const examples = teachingExamples(id, sdk === 'react');
        const [actor, focus, pattern] = evidence[id];

        const steps = resultTurns(events).flatMap((turn) =>
          resultSteps(events, turn, id, framework),
        );
        const matches = steps.filter(
          (step) =>
            step.focus === focus &&
            step.actor === (actor === 'Renderer' ? framework : actor),
        );
        const example = examples[focus];

        expect(matches.length, focus).toBeGreaterThan(0);
        if (!example) throw new Error('Missing example for ' + focus);
        expect(
          example.code
            .split('\n')
            .slice(example.start - 1, example.end)
            .join('\n'),
        ).toMatch(pattern);
        if (protocol === 'scripted' || protocol === 'runtime') {
          expect(steps.map((step) => step.actor)).not.toContain('Model');
        }
      },
    );
  }
}

test('Live introductions explain what changes instead of narrating the controls', () => {
  const instructions = Object.entries(lessonPrompts).filter(([, text]) =>
    /send (the|a) (sample )?prompt|click (the|on)|open (the )?workbench/i.test(
      text,
    ),
  );

  expect(instructions).toEqual([]);
  expect(lessonPrompts['system-instructions']).toMatch(/server.*browser/i);
  expect(lessonPrompts['provider-code-execution']).toMatch(/scripted/i);
  expect(lessonPrompts['json-parser']).toMatch(/validat/i);
  expect(lessonPrompts['tool-grouping']).toMatch(/group/i);
  expect(lessonPrompts['subagents']).toMatch(/ID/);
});
