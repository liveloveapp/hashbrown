import {
  parseMarkdown,
  type RenderedMarkdown,
  renderMarkdownTree,
} from '../lib/markdown';
import { collectSymbolReferences } from '../lib/symbol-references';
import { workbenchPageData } from '../lib/workbench-source-files';
import { symbolPopovers } from './api/symbol-context';
import { docsComponents } from './docs-components';

/**
 * Render docs or blog markdown with hover popovers on its symbol links. The
 * page's `hb-symbol-link` references are collected from the parsed tree and
 * only those symbols' popovers are built, so each page carries data for the
 * symbols it mentions and nothing else. A page with an `hb-workbench` panel
 * also gets its lesson source data, which checks the page's workbench
 * snippets against the example source. Runs at build time.
 *
 * @param source - Markdown without frontmatter.
 * @param sdk - The SDK whose docs are rendering (blog posts use `react`).
 * @param page - Names the page in build errors, for example
 *   `react/concept/functions` or `blog/<slug>`.
 */
export async function renderDocsMarkdown(
  source: string,
  sdk: string,
  page: string,
): Promise<RenderedMarkdown> {
  const parsed = await parseMarkdown(source);
  const popovers = await symbolPopovers(collectSymbolReferences(parsed.tree));
  const workbench = workbenchPageData(parsed.tree, sdk, page);
  return renderMarkdownTree(
    parsed,
    docsComponents(sdk, popovers, workbench, page.startsWith('blog/')),
  );
}
