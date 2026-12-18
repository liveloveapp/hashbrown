import { resultSteps } from '../examples/quickstart/runtime/workbench-result-steps';
import { recordedResult } from '../examples/quickstart/runtime/workbench-recorded';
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
              expect.objectContaining({
                name: 'Returns',
                status: 'running',
                subagentRunId: expect.stringMatching(/\/window$/),
              }),
              expect.objectContaining({
                name: 'Returns',
                status: 'complete',
                subagentRunId: expect.stringMatching(/\/receipt$/),
              }),
            ],
          }),
        );
        expect(states?.at(-1)).toMatchObject({
          runs: [
            {
              name: 'Returns',
              subagentRunId: expect.stringMatching(/\/window$/),
              status: 'complete',
              reply: expect.stringContaining('30 days'),
            },
            {
              name: 'Returns',
              subagentRunId: expect.stringMatching(/\/receipt$/),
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

for (const framework of ['react', 'angular'] as const) {
  test(
    framework +
      ' groups two orders and preserves the failed third call in its own row',
    () => {
      const base = resolve(
        import.meta.dirname,
        '../public/video/docs',
        workbenchMediaId('tool-grouping', framework),
      );
      const capture = parseWorkbenchCapture(
        JSON.parse(readFileSync(base + '-capture.json', 'utf8')),
      );

      const events = capture?.events ?? [];
      const steps = resultSteps(events, 1, 'tool-grouping', framework);
      const snapshots = steps.map(
        ({ index }) => recordedResult('tool-grouping', events[index])?.rows,
      );

      expect(capture).toMatchObject({ lesson: 'tool-grouping', framework });
      expect(steps.map((step) => step.focus)).toEqual([
        'request',
        'call',
        'handler',
        'response',
        'render',
      ]);
      expect(snapshots.map((rows) => rows?.length ?? 0)).toEqual([
        0, 1, 1, 2, 2,
      ]);
      expect(snapshots[2]?.[0].calls.map((call) => call.label)).toEqual([
        'Order #1041 found',
        'Order #1042 found',
      ]);
      expect(snapshots[4]?.[1]).toMatchObject({
        label: 'Order #1043 failed',
        error: 'Order service timed out.',
      });
      expect(
        new Set(
          snapshots[4]?.flatMap((row) =>
            row.calls.map((call) => call.toolCallId),
          ),
        ).size,
      ).toBe(3);
      expect(events.at(-1)?.status).toBe('complete');
      for (const suffix of workbenchMediaSuffixes)
        expect(existsSync(base + suffix), suffix).toBe(true);
    },
  );
}

for (const framework of ['react', 'angular'] as const) {
  for (const [lesson, outcome] of [
    [
      'custom-schema',
      {
        utc: '2026-12-18T17:00:00.000Z',
        issue: 'Choose an end time after the start time.',
      },
    ],
    [
      'schema-interop',
      {
        stage: 'transform',
        rows: expect.arrayContaining([
          {
            label: 'No offset',
            skillet: 'Rejected',
            zod: 'Rejected',
            ark: 'Local time',
          },
        ]),
      },
    ],
    [
      'conversation-recovery',
      { phase: 'complete', labelId: 'RL-1041', toolExecutions: 0 },
    ],
    [
      'expose-markdown',
      {
        stage: 'definition',
        children: {
          complete: true,
          value: expect.stringContaining('https://example.com/returns'),
        },
      },
    ],
    [
      'sources-attribution',
      {
        sources: [{ id: 'returns' }, { id: 'carrier' }],
        attributions: [expect.anything(), expect.anything(), expect.anything()],
      },
    ],
    [
      'provider-code-execution',
      { output: '$42.00', file: { title: 'refund-1041.csv' } },
    ],
  ] as const) {
    test(`${framework} ${lesson} ends on the recorded evidence and discloses scripted inputs`, () => {
      const id = workbenchMediaId(lesson, framework);
      const base = resolve(import.meta.dirname, '../public/video/docs', id);
      const capture = parseWorkbenchCapture(
        JSON.parse(readFileSync(base + '-capture.json', 'utf8')),
      );

      const events = capture?.events ?? [];
      const steps = resultSteps(events, 1, lesson, framework);
      const final = recordedResult(lesson, events[steps.at(-1)?.index ?? -1]);

      expect(capture).toMatchObject({ framework, lesson });
      expect(events.at(-1)?.status).toBe('complete');
      expect(final?.scenario).toMatchObject({ kind: lesson, ...outcome });
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(findWorkbenchLesson(lesson)).toMatchObject({
        protocol: 'scripted',
        endpoint: '',
      });
      expect(DOCS_DEMOS[id]?.recording).toMatch(/scripted/i);
      expect(readFileSync(base + '-transcript.txt', 'utf8')).toMatch(
        /scripted/i,
      );
      for (const suffix of workbenchMediaSuffixes)
        expect(existsSync(base + suffix), suffix).toBe(true);
    });
  }
}
