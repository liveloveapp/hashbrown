import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type WorkbenchLessonId,
  workbenchLessons,
} from '../../examples/quickstart/runtime/workbench-lessons';
import { assertWorkbenchLesson } from '../components/workbench/workbench-lessons';

type Placement = {
  sdk: 'react' | 'angular';
  surface: 'docs' | 'blog' | 'standalone';
  path: string;
  id: WorkbenchLessonId;
  launcher: boolean;
  index: number;
};

function embeds(sdk: Placement['sdk'], surface: 'docs' | 'blog'): Placement[] {
  const route = surface === 'docs' ? 'docs/' + sdk : 'blog';
  const root = join(import.meta.dirname, '../../content', route);
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .sort()
    .flatMap((name) => {
      if (!name.endsWith('.md')) return [];
      const text = readFileSync(join(root, name), 'utf8');
      const tags = text.matchAll(
        /<hb-workbench(-launcher)?\s+[^>]*?\blesson=["']([^"']+)["'][^>]*>/g,
      );
      return Array.from(tags, ([, launcher, id], index) => ({
        sdk,
        surface,
        path: '/' + route + '/' + name.slice(0, -3),
        id: assertWorkbenchLesson(id),
        launcher: !!launcher,
        index,
      }));
    });
}

/** Build the public browser checks from the same catalog and markdown as the site. */
export function workbenchReleaseMatrix(
  options: { live?: boolean; lessons?: string } = {},
) {
  const filter = options.lessons
    ?.split(',')
    .map((id) => assertWorkbenchLesson(id.trim()));
  const providers = new Set(
    workbenchLessons
      .filter(
        (lesson) =>
          !lesson.host &&
          (lesson.protocol === 'decision' || lesson.protocol === 'chat'),
      )
      .map((lesson) => lesson.id),
  );
  const seen = new Set<string>();
  return (['react', 'angular'] as const).flatMap((sdk) => {
    const standalone = workbenchLessons.map(({ id }): Placement => ({
      sdk,
      id,
      path: '/' + sdk + '.html?lesson=' + id,
      surface: 'standalone',
      index: 0,
      launcher: false,
    }));
    const placements = [
      ...standalone,
      ...embeds(sdk, 'docs'),
      ...embeds(sdk, 'blog'),
    ];
    return placements
      .filter((row) => !filter || filter.includes(row.id))
      .flatMap((row) => {
        const key = [sdk, row.surface, row.id].join('/');
        const live =
          options.live === true && providers.has(row.id) && !seen.has(key);
        seen.add(key);
        return [1366, row.surface === 'standalone' ? 320 : 375].map(
          (width) => ({ ...row, width, live: live && width === 1366 }),
        );
      });
  });
}

/** Require provider responses for every request after the Debugging lesson's intentional denial. */
export function verifyProviderRun(
  responses: readonly { status: number; source?: string }[],
  lesson?: WorkbenchLessonId,
) {
  const debugging = lesson === 'debugging';
  if (
    debugging &&
    (responses[0]?.status !== 403 || responses[0]?.source !== 'demo-failure')
  ) {
    throw new Error('Expected the demo denial before retrying');
  }
  const requests = debugging ? responses.slice(1) : responses;
  if (!requests.length) throw new Error('No provider request observed');
  for (const { status, source } of requests) {
    if (status !== 200 || source !== 'provider')
      throw new Error(
        'Unexpected Live response ' +
          status +
          ' (' +
          (source ?? 'unknown source') +
          ')',
      );
  }
  return requests.length;
}
