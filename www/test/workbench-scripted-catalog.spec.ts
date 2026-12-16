import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { parseWorkbenchCapture } from '../examples/quickstart/runtime/workbench-capture';
import { workbenchLessonGroups } from '../examples/quickstart/runtime/workbench-lessons';
import { DOCS_DEMOS } from '../src/components/elements/docs-demo-media';
import {
  findWorkbenchLesson,
  workbenchLiveAvailability,
  workbenchMediaId,
} from '../src/components/workbench/workbench-lessons';
import { requiresWorkbenchOpenAI } from '../src/tools/workbench-scripted-recording';
import { workbenchMediaSuffixes } from '../src/tools/workbench-media-publication';

for (const lesson of ['subagents', 'http-retries'] as const) {
  test(`${lesson} runs locally without routing prompts to a provider`, () => {
    const group = lesson === 'subagents' ? 'concepts' : 'production';

    const entry = findWorkbenchLesson(lesson);
    const groups = workbenchLessonGroups.filter((section) =>
      section.lessons.includes(lesson),
    );

    expect(entry).toMatchObject({ protocol: 'scripted', endpoint: '' });
    expect(groups.map((section) => section.id)).toEqual([group]);
  });

  for (const framework of ['react', 'angular'] as const) {
    test(`${framework} ${lesson} pairs a scripted recording with accessible fallback media`, () => {
      const id = workbenchMediaId(lesson, framework);
      const base = resolve(import.meta.dirname, '../public/video/docs', id);

      const media = DOCS_DEMOS[id];
      const transcript = readFileSync(base + '-transcript.txt', 'utf8');
      const capture = parseWorkbenchCapture(
        JSON.parse(readFileSync(base + '-capture.json', 'utf8')),
      );
      const states = capture?.events.flatMap(({ kind, release }) =>
        kind === 'parsed' && release ? [release] : [],
      );

      expect(workbenchLiveAvailability(lesson, framework)).toEqual({
        live: true,
      });
      expect(media?.recording).toMatch(/scripted/i);
      expect(transcript).toMatch(/scripted/i);
      expect(transcript).toMatch(/30[- ]day/);
      expect(transcript).toContain('receipt');
      for (const suffix of workbenchMediaSuffixes)
        expect(existsSync(base + suffix), suffix).toBe(true);
      expect(capture).toMatchObject({ lesson, framework });
      expect(capture?.events.at(-1)).toMatchObject({
        status: 'complete',
        turn: 1,
        release: { kind: lesson },
      });
      if (lesson === 'subagents') {
        expect(states).toContainEqual(
          expect.objectContaining({
            runs: [
              expect.objectContaining({ name: 'Research', status: 'complete' }),
              expect.objectContaining({ name: 'Review', status: 'running' }),
            ],
          }),
        );
        expect(states?.at(-1)).toMatchObject({
          runs: [
            {
              name: 'Research',
              status: 'complete',
              reply: expect.stringContaining('30 days'),
            },
            {
              name: 'Review',
              status: 'complete',
              reply: expect.stringContaining('receipt'),
            },
          ],
        });
      } else {
        expect(states?.at(0)).toMatchObject({ statuses: [429], reply: '' });
        expect(states?.at(-1)).toMatchObject({
          statuses: [429, 200],
          reply: 'Returns are accepted within 30 days with a receipt.',
        });
      }
    });
  }
}

test('scripted captures reject malformed or mismatched release data', () => {
  const frame = {
    sequence: 1,
    turn: 1,
    elapsedMs: 0,
    kind: 'parsed',
    source: 'scripted',
    application: {},
    messages: [],
  };
  const recording = {
    version: 1,
    lesson: 'subagents',
    framework: 'react',
    commit: null,
    recordedAt: '2026-12-15',
  };
  const malformed = [
    { kind: 'subagents', runs: [null] },
    { kind: 'http-retries', statuses: [429], reply: '' },
  ];

  const results = malformed.map((release) =>
    parseWorkbenchCapture({ ...recording, events: [{ ...frame, release }] }),
  );

  expect(results).toEqual([null, null]);
});

test('mixed provider recordings still require OpenAI credentials', () => {
  const selections = [
    undefined,
    'tools,subagents',
    'http-retries,local-models',
    'subagents,http-retries',
    'unknown',
  ];

  const results = selections.map(requiresWorkbenchOpenAI);

  expect(results).toEqual([true, true, false, false, true]);
});
