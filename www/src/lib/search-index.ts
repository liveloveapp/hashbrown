import { readApiIndex } from './api-reference';
import { listDocs, readDoc, SDKS } from './content';
import { listDotnetSymbols } from './dotnet-reference';

/** A column of a markdown table: which field to read and its header text. */
export interface MarkdownColumn<T extends object> {
  key: keyof T;
  header: string;
}

/** A docs page in the search sitemap. */
export interface SitemapEntry {
  url: string;
  title: string;
  description: string | undefined;
}

/** A documented symbol in the search index. */
export interface ApiReferenceEntry {
  url: string;
  symbol: string;
  kind: string;
  /** The npm package, e.g. `@hashbrownai/react`. */
  package: string;
}

/**
 * What the search overlay puts in its system prompt: the docs sitemap and the
 * API symbols, each as a markdown table.
 */
export interface SearchIndex {
  sitemap: string;
  apiReferences: string;
}

/**
 * Format a value for a markdown table cell: empty for `null`/`undefined`,
 * whitespace collapsed to single spaces, and pipes escaped.
 *
 * @param value - The cell's value.
 */
export function formatMarkdownCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

/**
 * Format rows as a compact markdown table (no padding), one row per entry.
 *
 * @param rows - The entries to list.
 * @param columns - Which fields to show, in order, and their headers.
 */
export function formatMarkdownTable<T extends object>(
  rows: readonly T[],
  columns: readonly MarkdownColumn<T>[],
): string {
  const header = `|${columns.map((column) => column.header).join('|')}|`;
  const separator = `|${columns.map(() => '---').join('|')}|`;
  const body = rows.map(
    (row) =>
      `|${columns.map((column) => formatMarkdownCell(row[column.key])).join('|')}|`,
  );
  return [header, separator, ...body].join('\n');
}

/** Every docs page of both SDKs with its frontmatter title and description. */
export function listSitemapEntries(): SitemapEntry[] {
  return SDKS.flatMap((sdk) =>
    listDocs(sdk).flatMap((slug) => {
      const doc = readDoc(sdk, slug);
      return doc
        ? [
            {
              url: `/docs/${sdk}/${slug.join('/')}`,
              title: doc.title,
              description: doc.description,
            },
          ]
        : [];
    }),
  ).sort((a, b) => a.url.localeCompare(b.url));
}

/** Searchable API pages, including qualified namespace members and C# anchors. */
export function listApiReferenceEntries(): ApiReferenceEntry[] {
  const report = readApiIndex();
  return report.packageNames
    .flatMap((packageName) => {
      const pkg = packageName.replace('@hashbrownai/', '');
      return Object.values(report.packages[packageName].symbols)
        .filter((entry) => !entry.isDeprecated)
        .map(({ name, kind }) => ({
          url: `/api/${pkg}/${name}`,
          symbol: name,
          kind,
          package: packageName,
        }));
    })
    .concat(
      listDotnetSymbols().flatMap((type) => {
        const url = '/api/dotnet/' + type.slug;
        return [
          {
            url,
            symbol: type.name,
            kind: 'C# Type',
            package: 'Hashbrown.AspNetCore',
          },
          ...type.members.map((member) => ({
            url: url + '#' + member.anchor,
            symbol: type.name + '.' + member.name,
            kind: 'C# Member',
            package: 'Hashbrown.AspNetCore',
          })),
        ];
      }),
    )
    .sort((a, b) => a.url.localeCompare(b.url));
}

/**
 * Build the search index from the docs markdown and the API reference JSON.
 * Replaces the Angular overlay's `import.meta.glob` over the same files.
 */
export function buildSearchIndex(): SearchIndex {
  return {
    sitemap: formatMarkdownTable(listSitemapEntries(), [
      { key: 'url', header: 'url' },
      { key: 'title', header: 'title' },
      { key: 'description', header: 'description' },
    ]),
    apiReferences: formatMarkdownTable(listApiReferenceEntries(), [
      { key: 'url', header: 'url' },
      { key: 'symbol', header: 'symbol' },
      { key: 'kind', header: 'kind' },
      { key: 'package', header: 'package' },
    ]),
  };
}
