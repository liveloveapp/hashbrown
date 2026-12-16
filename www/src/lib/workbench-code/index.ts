import type { WorkbenchLessonId } from '../../components/workbench/workbench-lessons';
import { chatExamples } from './chat';
import { returnsExamples } from './returns';
import { interactiveExamples } from './interactive';
import { workflowExamples } from './workflows';
import type { Examples } from './example';

/** Focused SDK examples are independent of the player's instrumentation and replay branches. */
export function teachingExamples(
  lesson: WorkbenchLessonId,
  react: boolean,
): Examples {
  return {
    ...chatExamples(react, lesson),
    ...returnsExamples(react, lesson),
    ...interactiveExamples(react, lesson),
    ...workflowExamples(react, lesson),
  };
}
