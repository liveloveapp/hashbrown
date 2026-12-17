const focuses = [
  'prompt',
  'request',
  'response',
  'state',
  'choose',
  'dismiss',
  'manual',
  'stepsCard',
  'reading',
  'owner',
  'allow',
  'compete',
  'conflict',
  'review',
  'draft',
  'ready',
  'save',
  'restore',
  'edit',
  'approve',
  'resume',
  'prepare',
  'execute',
  'validate',
  'progress',
  'policy',
  'transform',
  'decision',
  'suggest',
  'accept',
  'call',
  'handler',
  'continuation',
  'component',
  'selectStepsCard',
  'selectPlanReading',
  'schema',
  'plan',
  'partialTitle',
  'firstStep',
  'markdown',
  'parse',
  'render',
  'marker',
  'definition',
  'citation',
  'cancel',
  'error',
] as const;

/** Semantic locations shared by captured steps, live events and static source. */
export type SourceFocus = (typeof focuses)[number];

/** Build-time source locations, inclusive and one-based. */
export type SourceRanges = Partial<
  Record<
    SourceFocus,
    {
      start: number;
      end: number;
      /** A self-contained highlighted pattern with its own local line numbering. */
      example?: { html: string; start: number; end: number };
      excerpt?: { title: string; start: number; end: number };
    }
  >
>;

/** Restrict frame messages to the known teaching points. */
export function isSourceFocus(value: unknown): value is SourceFocus {
  return typeof value === 'string' && focuses.some((key) => key === value);
}

/** Move the emphasis within the source scroller without moving the containing page. */
export function focusSource(
  view: HTMLElement,
  range: SourceRanges[SourceFocus],
) {
  const previous = view.querySelectorAll<HTMLElement>('.wb-source-hit');
  const start =
    range && view.querySelector<HTMLElement>(`[data-line="${range.start}"]`);
  if (
    start &&
    previous[0] === start &&
    previous.length === range.end - range.start + 1
  )
    return;
  previous.forEach((el) => el.classList.remove('wb-source-hit'));
  if (!start || !range) return;
  // A replacement excerpt has no previous CSS background to transition from.
  // Give just the newly mounted lines a brief emphasis in that case.
  const motion = window.matchMedia?.(
    '(prefers-reduced-motion: no-preference)',
  ).matches;
  let line: Element | null = start;
  for (let i = range.start; i <= range.end && line; i++) {
    line.classList.add('wb-source-hit');
    if (motion && !previous.length)
      line.animate?.(
        [{ backgroundColor: '#ffc66b' }, { backgroundColor: '#fff2d9' }],
        { duration: 250, easing: 'ease-out' },
      );
    line = line.nextElementSibling;
  }
  const top = Math.max(0, start.offsetTop - 64);
  const smooth =
    previous.length > 0 &&
    Math.abs(top - view.scrollTop) < view.clientHeight &&
    motion;
  if (smooth && view.scrollTo) view.scrollTo({ top, behavior: 'smooth' });
  else view.scrollTop = top;
}
