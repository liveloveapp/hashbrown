import {
  focusSource,
  type SourceFocus,
  type SourceRanges,
} from './workbench-source-focus';
import type { ResultLesson } from './workbench-guided-lessons';

/** A docs code example's inclusive, one-based location in the lesson. */
export interface WorkbenchSourceSnippet {
  readonly path: string;
  readonly start: number;
  readonly end: number;
}

/** A lazy file browser for the same build-time highlighted sources as the docs. */
export function createSourcePane(
  lesson: ResultLesson,
  sdk: string,
  signal: AbortSignal,
) {
  const pane = document.createElement('section');
  pane.className = 'wb-result-source';
  pane.setAttribute('aria-label', 'Lesson source');
  const files = document.createElement('select');
  files.setAttribute('aria-label', 'Source file');
  const view = document.createElement('div');
  view.className = 'wb-result-file';
  view.tabIndex = 0;
  // Reflow can push the current line below the fold without changing steps.
  // Leave ordinary reading and scrolling alone while the pane size is stable.
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (!view.clientHeight) return;
      const hit = view.querySelector<HTMLElement>('.wb-source-hit');
      if (!hit) return;
      const offset = hit.offsetTop - view.scrollTop;
      if (offset < 0 || offset + hit.offsetHeight > view.clientHeight)
        view.scrollTop = Math.max(
          0,
          hit.offsetTop - Math.min(64, view.clientHeight / 4),
        );
    });
    observer.observe(view);
    signal.addEventListener('abort', () => observer.disconnect(), {
      once: true,
    });
  }
  const bar = document.createElement('div');
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy';
  const title = document.createElement('strong');
  const expand = document.createElement('button');
  expand.type = 'button';
  bar.append(title, files, expand, copy);
  const status = document.createElement('p');
  pane.append(status);
  let requested = false;
  let full = false;
  let pinned = false;
  let snippet: WorkbenchSourceSnippet | undefined;
  let linked: WorkbenchSourceSnippet | undefined;
  /** Keep step code as the default and reserve the clicked range for Full file. */
  function linkSnippet(next: SourceFocus, target: WorkbenchSourceSnippet) {
    if (signal.aborted) return;
    current = next;
    full = false;
    pinned = false;
    snippet = undefined;
    linked = target;
    display?.();
  }
  let current: SourceFocus = 'prompt';
  let display: (() => void) | undefined;
  function focus(next: SourceFocus) {
    if (next === current) return;
    linked = undefined;
    if (snippet) {
      snippet = undefined;
      full = false;
      pinned = false;
      files.selectedIndex = 0;
    }
    current = next;
    display?.();
  }
  /** Open only known lesson files; a message's path never becomes a fetch URL. */
  function openSnippet(target: WorkbenchSourceSnippet) {
    if (
      signal.aborted ||
      !Number.isSafeInteger(target.start) ||
      !Number.isSafeInteger(target.end) ||
      target.start < 1 ||
      target.end < target.start ||
      (display &&
        !Array.from(files.options).some(
          (option) => option.value === target.path,
        ))
    )
      return;
    linked = undefined;
    snippet = target;
    if (display) {
      focusSource(view, undefined);
      display();
    } else void load();
  }
  let reset: ReturnType<typeof setTimeout>;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(view.textContent ?? '');
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select to copy';
      const range = document.createRange();
      range.selectNodeContents(view);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
    clearTimeout(reset);
    reset = setTimeout(() => (copy.textContent = 'Copy'), 1600);
  };
  signal.addEventListener('abort', () => clearTimeout(reset));
  const missingAsset = new Error('Source asset expired');
  async function request(url: string, refresh = false) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timeout = setTimeout(cancel, 30_000);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: refresh ? 'reload' : 'default',
      });
      if (response.status === 404 || response.status === 410)
        throw missingAsset;
      if (!response.ok) throw new Error('Source unavailable');
      return await response.json();
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
    }
  }
  async function load(refresh = false) {
    if (requested || signal.aborted) return;
    requested = true;
    const selected = files.value;
    status.textContent = 'Loading source…';
    pane.replaceChildren(status);
    try {
      const data: {
        excerpts?: string;
        files: {
          path: string;
          html?: string;
          asset?: string;
          ranges?: SourceRanges;
          excerpts?: string;
        }[];
      } = await request('/source/' + lesson + '-' + sdk + '.json', refresh);
      if (!data.files.length) throw new Error('Empty source');
      if (signal.aborted) return;
      files.replaceChildren(...data.files.map((file) => new Option(file.path)));
      if (data.files.some((file) => file.path === selected))
        files.value = selected;
      pane.replaceChildren(bar, view);
      let shown = '';
      const fullFiles = new Map<string, string>();
      const pending = new Set<string>();
      async function readFile(asset: string) {
        if (pending.has(asset)) return;
        pending.add(asset);
        try {
          const { html } = await request('/source/files/' + asset + '.json');
          if (typeof html !== 'string') throw new Error('Invalid source');
          if (signal.aborted) return;
          fullFiles.set(asset, html);
          // A later selection wins, including a return to step code.
          if (shown === asset) display?.();
        } catch (error) {
          if (signal.aborted || shown !== asset) return;
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.textContent = 'Try again';
          retry.onclick = () => {
            shown = '';
            if (error === missingAsset) {
              // A new deployment may have replaced the hash. Re-read the
              // index on explicit retry, preserving the selected file path.
              requested = false;
              display = undefined;
              void load(true);
            } else display?.();
          };
          view.replaceChildren('Source unavailable. ', retry);
        } finally {
          pending.delete(asset);
        }
      }
      // Keep real numbered excerpts as a fallback for older source indexes.
      // Modern indexes also carry focused SDK examples with local numbering.
      const excerpts = data.files.map((file, index) => {
        if (
          !file.ranges ||
          Object.values(file.ranges).every((range) => range.example)
        )
          return [];
        const template = document.createElement('template');
        template.innerHTML =
          file.excerpts ??
          (index === 0 ? data.excerpts : undefined) ??
          file.html ??
          '';
        return Array.from(
          template.content.querySelectorAll<HTMLElement>('[data-line]'),
        );
      });
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      pre.append(code);
      display = () => {
        if (snippet) {
          const index = data.files.findIndex(
            (file) => file.path === snippet?.path,
          );
          if (index === -1) snippet = undefined;
          else {
            files.selectedIndex = index;
            full = true;
          }
        }
        // Each point belongs to exactly one file. Keep an explicit file
        // selection pinned, otherwise follow the step into the server or SDK.
        const indexFor = (key: SourceFocus) =>
          data.files.findIndex((file) => file.ranges?.[key]?.excerpt);
        const key =
          current === 'prompt' && indexFor(current) < 0
            ? lesson === 'tools'
              ? 'call'
              : 'render'
            : current;
        const index = indexFor(key);
        const active = data.files[index]?.ranges?.[key];
        if (!pinned && !snippet && index >= 0) files.selectedIndex = index;
        const excerpt = active?.excerpt;
        const short = !full && !!excerpt;
        files.hidden = short;
        title.hidden = !short;
        expand.hidden = !excerpt;
        expand.textContent = short ? 'Full file' : 'Step code';
        view.classList.toggle('is-excerpt', short);
        if (short && active?.example) {
          title.textContent = excerpt.title;
          copy.disabled = false;
          const { html, start, end } = active.example;
          if (shown !== html) {
            shown = html;
            code.innerHTML = html;
            if (pre.parentElement !== view) view.replaceChildren(pre);
            view.scrollTop = 0;
            view.scrollLeft = 0;
          }
          focusSource(view, { start, end });
        } else if (short) {
          copy.disabled = false;
          title.textContent = excerpt.title;
          const id =
            'excerpt-' + index + '-' + excerpt.start + '-' + excerpt.end;
          if (shown !== id) {
            shown = id;
            const selected = excerpts[index].filter((line) => {
              const n = Number(line.dataset.line);
              return n >= excerpt.start && n <= excerpt.end;
            });
            const indent = Math.min(
              ...selected
                .filter((line) => line.textContent?.trim())
                .map((line) => line.textContent?.search(/\S/) ?? 0),
            );
            const fragment = document.createDocumentFragment();
            selected.forEach((line, index) => {
              if (index) fragment.append('\n');
              const copy = line.cloneNode(true) as HTMLElement;
              const first = document
                .createTreeWalker(copy, NodeFilter.SHOW_TEXT)
                .nextNode();
              if (first && indent > 0)
                first.textContent = first.textContent?.slice(indent) ?? '';
              fragment.append(copy);
            });
            code.replaceChildren(fragment);
            view.replaceChildren(pre);
            view.scrollTop = 0;
            view.scrollLeft = 0;
          }
          focusSource(view, active);
        } else {
          const file = data.files[files.selectedIndex];
          const html = file.asset ? fullFiles.get(file.asset) : file.html;
          if (file.asset && html === undefined) {
            if (shown !== file.asset) {
              shown = file.asset;
              view.textContent = 'Loading source…';
              copy.disabled = true;
              void readFile(file.asset);
            }
            return;
          }
          if (shown !== file.path) {
            shown = file.path;
            copy.disabled = false;
            view.innerHTML = html ?? '';
            view.scrollTo?.(0, 0);
          }
          if (snippet || file.ranges)
            focusSource(view, snippet ?? file.ranges?.[key]);
        }
      };
      expand.onclick = () => {
        snippet = full ? undefined : linked;
        linked = undefined;
        pinned = false;
        full = !full;
        display?.();
      };
      files.onchange = () => {
        pinned = true;
        snippet = undefined;
        display?.();
      };
      display();
    } catch {
      if (signal.aborted) return;
      requested = false;
      status.textContent = 'Source unavailable. ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Try again';
      retry.onclick = () => void load(true);
      status.append(retry);
    }
  }
  return { pane, load, focus, openSnippet, linkSnippet };
}
