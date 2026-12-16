import type { WorkbenchLessonId } from './workbench-lessons';

/** Lessons with a verified step sequence, renderer and source map in both SDKs. */
export const guidedLessons = [
  'tools',
  'prose',
] as const satisfies readonly WorkbenchLessonId[];

/** A lesson supported by the shared result and step player. */
export type ResultLesson = (typeof guidedLessons)[number];

/** Keep the blog, docs, standalone shell and generated assets in sync. */
export function isGuidedLesson(id: string | undefined): id is ResultLesson {
  return guidedLessons.some((lesson) => lesson === id);
}
