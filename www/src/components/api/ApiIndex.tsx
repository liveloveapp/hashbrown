'use client';

import { useMemo, useState } from 'react';
import type { MinimizedApiReport } from '../../lib/api-reference';
import styles from './ApiIndex.module.css';
import { filterPackages, listKinds, toggleKind } from './api-index';
import { KindChip } from './KindChip';
import { SymbolChip } from './SymbolChip';

/** Tabler "search" icon, as the Angular `www-search` renders it. */
function SearchIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      style={{ height: '16px', width: '16px' }}
      aria-hidden="true"
    >
      <path d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" />
      <path d="M21 21l-6 -6" />
    </svg>
  );
}

/**
 * The `/api` index: search, kind filter and every symbol grouped by package.
 * Port of `pages/api/index.page.ts`; the report comes from the server as props.
 */
export function ApiIndex({
  report,
  dotnetTypes = [],
}: {
  report: MinimizedApiReport;
  dotnetTypes?: readonly { name: string; slug: string }[];
}) {
  const [selectedKind, setSelectedKind] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const kinds = useMemo(() => listKinds(report), [report]);
  const packages = filterPackages(report, selectedKind, searchTerm);
  const needle = searchTerm.trim().toLocaleLowerCase();
  const types = selectedKind
    ? []
    : dotnetTypes.filter(({ slug }) =>
        slug.toLocaleLowerCase().includes(needle),
      );

  return (
    <div className={styles.index}>
      <div className={styles.controls}>
        <h1>API Reference</h1>
        <div className={styles.search}>
          <label htmlFor="api-search">
            <SearchIcon />
          </label>
          <input
            id="api-search"
            type="search"
            aria-label="Search symbols"
            placeholder="Search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>
      </div>
      <div className={styles.filters}>
        <p>Filter by identifier type</p>
        <div className={styles.kinds}>
          {kinds.map((kind) => (
            <KindChip
              key={kind}
              kind={kind}
              selected={kind === selectedKind}
              onChange={(clicked) =>
                setSelectedKind((current) => toggleKind(current, clicked))
              }
            />
          ))}
        </div>
      </div>
      <hr />
      <div className={styles.packages}>
        {packages.map((pkg) => [
          <h2 key={`${pkg.packageName}-title`}>{pkg.packageName}</h2>,
          <div key={pkg.packageName} className={styles.symbols}>
            {pkg.symbols.map((symbol) => (
              <SymbolChip key={symbol.canonicalReference} symbol={symbol} />
            ))}
          </div>,
        ])}
        {types.length > 0 && (
          <section
            className={styles.dotnet}
            aria-labelledby="dotnet-api-heading"
          >
            <h2 id="dotnet-api-heading">Hashbrown.AspNetCore · C# API</h2>
            <p>Upcoming 0.1.0-preview.2 · Unreleased</p>
            <div className={styles.symbols}>
              {types.map(({ slug, name }) => (
                <a key={slug} href={'/api/dotnet/' + slug}>
                  {name}
                </a>
              ))}
            </div>
          </section>
        )}
        {!packages.length && !types.length && (
          <p role="status">
            No matching symbols. Try a different name or clear the filter.
          </p>
        )}
      </div>
    </div>
  );
}
