import type { SearchIndex } from '../../lib/search-index';
import styles from './SearchOverlay.module.css';
import { ApiResult, ApiResults, DocResult, DocResults } from './SearchResults';

/** Read the compact tables produced by formatMarkdownTable, including escaped pipes. */
function matches(table: string, terms: string[]) {
  return table
    .split('\n')
    .slice(2)
    .flatMap((row) => {
      const text = row.toLowerCase();
      if (!terms.every((term) => text.includes(term))) return [];
      const [url, label, detail, pkg] = row
        .slice(1, -1)
        .split(/(?<!\\)\|/u)
        .map((cell) => cell.replaceAll('\\|', '|'));
      const name = label.toLowerCase();
      const score = terms.includes(name)
        ? 2
        : Number(terms.some((term) => name.includes(term)));
      return [{ url, label, detail, pkg, score }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

/** Keep docs and API navigation available from the loaded index if chat fails. */
export function KeywordResults({
  index,
  query,
}: {
  index: SearchIndex;
  query: string;
}) {
  const terms = query.trim().toLowerCase().split(/\s+/u);
  const docs = matches(index.sitemap, terms);
  const api = matches(index.apiReferences, terms);
  if (!docs.length && !api.length) {
    return (
      <p role="status" className={styles.error}>
        No keyword matches. Try a page title or API name.
      </p>
    );
  }

  const pages = docs.length > 0 && (
    <DocResults>
      {docs.map(({ url, label, detail }) => (
        <DocResult key={url} url={url} title={label} subtitle={detail} />
      ))}
    </DocResults>
  );
  const symbols = api.length > 0 && (
    <ApiResults>
      {api.map(({ url, label, detail, pkg }) => (
        <ApiResult
          key={url}
          url={url}
          symbol={label}
          kind={detail}
          package={pkg}
        />
      ))}
    </ApiResults>
  );
  const apiFirst = api[0]?.score === 2;
  return (
    <section>
      <p role="status">Showing keyword matches.</p>
      {apiFirst ? symbols : pages}
      {apiFirst ? pages : symbols}
    </section>
  );
}
