import { isScriptedLesson } from '../../examples/quickstart/runtime/workbench-lesson-prompts';
import type { WorkbenchReleaseResult } from '../../examples/quickstart/runtime/workbench-release-result';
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
  if (report.lesson === 'custom-schema')
    return [
      [0, complete, 'Skillet converts 9 a.m. Pacific to 17:00 UTC.'],
      [complete, duration / 2, 'The second window ends when it starts.'],
    ];
  if (report.lesson === 'schema-interop')
    return [
      [0, complete, 'All three reject a zero-minute pickup.'],
      [complete, duration / 2, 'Only ArkType accepts local time.'],
    ];
  if (report.lesson === 'conversation-recovery')
    return [
      [0, complete, 'Restore the pending label request.'],
      [complete, duration / 2, 'Reuse RL-1041. No second tool call.'],
    ];
  if (report.lesson === 'expose-markdown')
    return [
      [0, complete, 'The model supplies Markdown.'],
      [complete, duration / 2, 'The app controls the citation UI.'],
    ];
  if (report.lesson === 'sources-attribution')
    return [
      [0, complete, 'Two sources support the answer.'],
      [complete, duration / 2, 'Three attributions keep their answer IDs.'],
    ];
  if (report.lesson === 'provider-code-execution')
    return [
      [0, complete, 'Code Interpreter calculates a refund.'],
      [complete, duration / 2, 'The answer cites the CSV file.'],
    ];
  if (report.lesson === 'tool-grouping')
    return [
      [0, complete, 'Two successful lookups form one group.'],
      [complete, duration / 2, 'Order #1043 failed and stays separate.'],
    ];
  if (report.lesson === 'subagents')
    return [
      [0, complete, 'Two calls to Returns start in parallel.'],
      [
        complete,
        duration / 2,
        'The second call finishes first. Each reply keeps its run ID.',
      ],
    ];
  if (report.lesson === 'http-retries')
    return [
      [0, complete, 'HTTP 429 triggers one automatic retry.'],
      [complete, duration / 2, 'Only the accepted request starts a stream.'],
    ];
  return undefined;
}

const descriptions: Record<WorkbenchReleaseResult['kind'], string> = {
  'custom-schema':
    'Skillet converts the pickup time to a Date and flags the end field when both times are equal.',
  'schema-interop':
    'Skillet, Zod and ArkType agree on the pickup windows. Only the ArkType parser accepts a local time. Zod and ArkType keep three fractional digits.',
  'conversation-recovery':
    'The restored call matches carrier label RL-1041 for order #1041. Resuming with this result runs zero browser tools.',
  'expose-markdown':
    'Only children comes from the model. The application configures citations for the 30-day return policy and receipt requirement.',
  'sources-attribution':
    'The returns policy and carrier requirements are distinct sources. Each of the three attributions retains its original answer ID.',
  'provider-code-execution':
    'Scripted provider events show a $42.00 refund and metadata for refund-1041.csv. The browser never executes the Python code.',
  'tool-grouping':
    'The group retains orders #1041 and #1042. Order #1043 remains visible with its timeout error.',
  subagents:
    'The /receipt call finishes first and confirms that a receipt is required. The /window call then reports a 30-day return window. Both calls use the name Returns.',
  'http-retries':
    'HttpTransport waits after the simulated rejection, then receives HTTP 200 on the second attempt within the same turn. Returns are accepted within 30 days with a receipt.',
};

/** Describe the observed result in the accessible video transcript. */
export function scriptedTranscript(lesson: string): string {
  if (!isScriptedLesson(lesson))
    throw new Error('Missing scripted transcript for ' + lesson);
  return descriptions[lesson];
}
