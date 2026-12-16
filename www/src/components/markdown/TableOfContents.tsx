'use client';

import { useEffect, useRef, useState } from 'react';
import type { Heading } from '../../lib/rehype-heading-ids';
import styles from './MarkdownPage.module.css';

/**
 * The on-page table of contents. Highlights the first fully visible heading
 * and fades out once the end of the article is on screen, like the Analog
 * `MarkdownPage` menu.
 */
export function TableOfContents({ headings }: { headings: Heading[] }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [faded, setFaded] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const elements = headings
      .map((heading) => document.getElementById(heading.id))
      .filter((el): el is HTMLElement => el !== null);
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio >= 1) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = headings.find((heading) => visible.has(heading.id));
        if (first) {
          setActiveId(first.id);
        }
      },
      { threshold: 1 },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [headings]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setFaded(true);
      } else if (
        entry.rootBounds &&
        entry.boundingClientRect.top > entry.rootBounds.bottom
      ) {
        setFaded(false);
      }
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <nav
        aria-label="On this page"
        className={faded ? `${styles.toc} ${styles.faded}` : styles.toc}
      >
        {headings.map((heading, index) => (
          <a
            key={`${heading.id}-${index}`}
            href={`#${heading.id}`}
            aria-current={activeId === heading.id ? 'location' : undefined}
            className={activeId === heading.id ? styles.active : undefined}
            style={{ paddingLeft: 24 + (heading.level - 2) * 8 }}
            onClick={(event) => {
              event.preventDefault();
              history.replaceState(null, '', `#${heading.id}`);
              document
                .getElementById(heading.id)
                ?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            {heading.text}
          </a>
        ))}
      </nav>
      <div ref={sentinelRef} className={styles.sentinel} />
    </>
  );
}
