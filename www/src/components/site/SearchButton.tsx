'use client';

import { CommandIcon, SearchIcon } from './icons';
import { SEARCH_OVERLAY_OPEN_EVENT } from './links';
import styles from './Header.module.css';

/**
 * The header's search trigger. Dispatches the search overlay's open event on
 * `window` and shows the ⌘K shortcut hint.
 */
export function SearchButton() {
  const search = () => {
    window.dispatchEvent(new CustomEvent(SEARCH_OVERLAY_OPEN_EVENT));
  };

  return (
    <button
      type="button"
      className={styles.search}
      aria-label="Search"
      aria-keyshortcuts="Meta+K Control+K"
      onClick={search}
    >
      <SearchIcon height="18px" width="18px" />
      <kbd>
        <CommandIcon height="16px" width="16px" />
      </kbd>
      <kbd>k</kbd>
    </button>
  );
}
