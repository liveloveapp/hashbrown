import { type WorkbenchLessonId, workbenchLessons } from './workbench-lessons';
import { getWorkbenchEmbedMode } from './workbench-embed';

/** Every lesson has a recording, an event mapping and a renderer for each SDK. */
export const guidedLessons: readonly WorkbenchLessonId[] = workbenchLessons.map(
  ({ id }) => id,
);

/** A lesson supported by the shared result and step player. */
export type ResultLesson = WorkbenchLessonId;

/** Keep the blog, docs, standalone shell and generated assets in sync. */
export function isGuidedLesson(id: string | undefined): id is ResultLesson {
  return guidedLessons.some((lesson) => lesson === id);
}

/** Isolate the first recording from stateful Live clients, even when Live opens first. */
export function isRecordedSession(search: string, id: string) {
  return (
    id === '1' &&
    getWorkbenchEmbedMode(search) !== 'live' &&
    new URLSearchParams(search).get('mode') !== 'debug'
  );
}
