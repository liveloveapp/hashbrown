import { workbenchLessons } from '../../examples/quickstart/runtime/workbench-lessons';
import type { WorkbenchRecordingCue } from './workbench-recording-cues';

/** Only a selection made entirely of browser-local lessons can omit server credentials. */
export function requiresWorkbenchOpenAI(selection: string | undefined) {
  return !selection?.split(',').every((id) => {
    const lesson = workbenchLessons.find((entry) => entry.id === id);
    return lesson && ['scripted', 'runtime', 'local'].includes(lesson.protocol);
  });
}

/** Captions for the in-browser scenarios, synchronized with the SDK's completion. */
export function workbenchScriptedRecordingCues(
  report: {
    readonly lesson: string;
    readonly phases: Readonly<Record<string, number>>;
  },
  duration: number,
): readonly WorkbenchRecordingCue[] | undefined {
  const complete = report.phases['firstComplete'];
  if (report.lesson === 'tool-grouping')
    return [
      [0, complete, 'Two successful lookups form one group.'],
      [complete, duration / 2, 'Order #1043 failed and stays separate.'],
    ];
  if (report.lesson === 'subagents')
    return [
      [0, complete, 'Research and Review start separate runs.'],
      [
        complete,
        duration / 2,
        'Each reply belongs to its own subagent run ID.',
      ],
    ];
  if (report.lesson === 'http-retries')
    return [
      [0, complete, 'HTTP 429 triggers one automatic retry.'],
      [complete, duration / 2, 'Only the accepted request starts a stream.'],
    ];
  return undefined;
}
