'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { StarShineIcon } from './icons';
import { GITHUB_REPO_URL } from './links';
import styles from './GitHubStarButton.module.css';

/** The `localStorage` key the button caches the star count under. */
export const GITHUB_STAR_COUNT_KEY = 'gitHubStarCount';

const REFRESH_AFTER_KEY = 'gitHubStarsRefreshAfter';
const CHANGE_EVENT = 'hashbrown:github-star-count';

function readStars(): number {
  try {
    const stars = Number(localStorage.getItem(GITHUB_STAR_COUNT_KEY));
    return Number.isNaN(stars) ? 0 : stars;
  } catch {
    return 0;
  }
}

// Share a short retry window across navigations, including when the CDN
// returns no count. A successful refresh extends this to the CDN lifetime.
function shouldRefresh(): boolean {
  try {
    const now = Date.now();
    if (Number(localStorage.getItem(REFRESH_AFTER_KEY)) > now) return false;
    localStorage.setItem(REFRESH_AFTER_KEY, String(now + 60_000));
  } catch {
    // The browser's HTTP cache can still serve the request.
  }
  return true;
}

function writeStars(stars: number): void {
  try {
    localStorage.setItem(GITHUB_STAR_COUNT_KEY, stars.toString());
    localStorage.setItem(REFRESH_AFTER_KEY, String(Date.now() + 3_600_000));
  } catch {
    // Storage can be unavailable (private mode); the count just isn't cached.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Link to the repository and refresh its cached count when the header is visible. */
export function GitHubStarButton() {
  const stars = useSyncExternalStore(subscribe, readStars, () => 0);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!link.current || typeof IntersectionObserver === 'undefined') return;
    let timer: number | undefined;
    const refresh = () => {
      observer.disconnect();
      if (!shouldRefresh()) return;
      fetch('/_/github-stars', { keepalive: true })
        .then((response) =>
          response.status === 200 ? response.json() : undefined,
        )
        .then((value) => {
          if (typeof value?.stars === 'number') writeStars(value.stars);
        })
        .catch(() => undefined);
    };
    // Ignore transient desktop layouts during rotation or resizing.
    const observer = new IntersectionObserver((entries) => {
      window.clearTimeout(timer);
      if (entries.at(-1)?.isIntersecting) {
        timer = window.setTimeout(refresh, 400);
      }
    });
    observer.observe(link.current);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return (
    <a
      ref={link}
      className={styles.button}
      href={GITHUB_REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <div className={styles.stars}>
        {stars > 0 && <div className={styles.count}>{stars}</div>}
        <StarShineIcon height="18px" width="18px" className={styles.star} />
        <div className={styles.label}>on GitHub</div>
      </div>
    </a>
  );
}
