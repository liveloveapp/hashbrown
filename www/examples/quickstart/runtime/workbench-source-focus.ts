const focuses = [
  'prompt',
  'call',
  'handler',
  'continuation',
  'component',
  'schema',
  'plan',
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
  let line: Element | null = start;
  for (let i = range.start; i <= range.end && line; i++) {
    line.classList.add('wb-source-hit');
    line = line.nextElementSibling;
  }
  const top = Math.max(0, start.offsetTop - 64);
  const smooth =
    previous.length > 0 &&
    Math.abs(top - view.scrollTop) < view.clientHeight &&
    window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
  if (smooth && view.scrollTo) view.scrollTo({ top, behavior: 'smooth' });
  else view.scrollTop = top;
}
